"use client";

import {
  Background, Controls, EdgeChangeset, NodeChangeset, ReactFlow, ReactFlowProvider, useEdgesState, useNodesState, useReactFlow,
  type Connection,
} from "@xyflow/react";
import { useCallback, useEffect, useRef, type DragEvent } from "react";
import { useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { getService } from "@/content/services";
import { addPart, connect, linkProblem, removeParts } from "@/design/edits";
import { FlowEdge, type FlowEdgeType } from "./flow-edge";
import { PartNode, type PartNodeType } from "./part-node";

const nodeTypes = { part: PartNode };
const edgeTypes = { flow: FlowEdge };
const FIT = { padding: "28px", maxZoom: 1.1 } as const;
const HALF_PART = { x: 82, y: 40 };

export const DRAG_TYPE = "application/x-sds-service";

interface BoardProps {
  editable: boolean;
  /** Called with a plain explanation when a connection is refused. */
  onProblem?: (message: string) => void;
  /** Games hide what the other parts are doing until the player looks inside. */
  revealed?: ReadonlySet<string>;
  onPartClick?: (partId: string) => void;
}

export function Board(props: BoardProps) {
  return (
    <ReactFlowProvider>
      <BoardCanvas {...props} />
    </ReactFlowProvider>
  );
}

function BoardCanvas({ editable, onProblem, revealed, onPartClick }: BoardProps) {
  const store = useSimulatorStore();
  const design = useSimulator((state) => state.design);
  const selection = useSimulator((state) => state.selection);
  const focus = useSimulator((state) => state.focus);
  const running = useSimulator((state) => state.running);
  const [nodes, setNodes, onNodesChange] = useNodesState<PartNodeType>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdgeType>([]);
  const { fitView, screenToFlowPosition, getNodes } = useReactFlow();
  const container = useRef<HTMLDivElement>(null);

  // The design is the truth. The canvas keeps only its own measurements between updates.
  useEffect(() => {
    setNodes((previous) => {
      const known = new Map(previous.map((node) => [node.id, node]));
      return design.parts.map((part) => ({
        ...known.get(part.id),
        id: part.id,
        type: "part" as const,
        position: { x: part.x, y: part.y },
        data: { partId: part.id, editable, hidden: revealed !== undefined && !revealed.has(part.id) },
        selected: selection?.type === "part" && selection.id === part.id,
        ariaLabel: `${getService(part.service).aws.name}, ${part.id}`,
      }));
    });
    setEdges(design.links.map((link) => ({
      id: link.id, type: "flow" as const, source: link.source, target: link.target, data: { carries: link.carries },
      selected: selection?.type === "link" && selection.id === link.id,
    })));
  }, [design, selection, editable, revealed, setNodes, setEdges]);

  const partCount = design.parts.length;
  useEffect(() => {
    // Wait a frame so new parts have been measured before the view is fitted around them.
    const frame = requestAnimationFrame(() => void fitView({ ...FIT, duration: 250 }));
    return () => cancelAnimationFrame(frame);
  }, [partCount, fitView]);

  useEffect(() => {
    if (!focus) return;
    // Neighbours stay in view, because a part only makes sense next to what it talks to.
    const near = store.getState().design.links.filter((link) => link.source === focus.partId || link.target === focus.partId).flatMap((link) => [link.source, link.target]);
    void fitView({ ...FIT, nodes: [...new Set([focus.partId, ...near])].map((id) => ({ id })), duration: 500 });
  }, [focus, fitView, store]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void fitView(FIT));
    });
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [fitView]);

  useEffect(() => {
    container.current?.querySelectorAll<SVGSVGElement>(".react-flow__edges svg").forEach((svg) => (running ? svg.unpauseAnimations() : svg.pauseAnimations()));
  }, [running, edges]);

  const handleNodes = useCallback((changeset: NodeChangeset<PartNodeType>) => {
    const changes = changeset.toArray();
    // Selecting and removing go through the store, which then updates the canvas.
    onNodesChange(new NodeChangeset(changes.filter((change) => change.type !== "remove" && change.type !== "select")));
    const picked = changes.find((change) => change.type === "select" && change.selected);
    if (picked && "id" in picked) store.getState().select({ type: "part", id: picked.id });
  }, [onNodesChange, store]);

  const handleEdges = useCallback((changeset: EdgeChangeset<FlowEdgeType>) => {
    const changes = changeset.toArray();
    onEdgesChange(new EdgeChangeset(changes.filter((change) => change.type !== "remove" && change.type !== "select")));
    for (const change of changes) {
      if (change.type === "select" && change.selected) store.getState().select({ type: "link", id: change.id });
    }
  }, [onEdgesChange, store]);

  /** Removes the part and its lines in one go, so one undo brings all of it back. */
  const handleDelete = useCallback(async ({ nodes: parts, edges: links }: { nodes: { id: string }[]; edges: { id: string }[] }) => {
    if (parts.length === 0 && links.length === 0) return false;
    const lines = new Set(links.map((link) => link.id));
    store.getState().edit((d) => removeParts({ ...d, links: d.links.filter((link) => !lines.has(link.id)) }, new Set(parts.map((part) => part.id))));
    return false;
  }, [store]);

  const handleConnect = useCallback(({ source, target }: Connection) => {
    const problem = linkProblem(store.getState().design, source, target);
    if (problem) onProblem?.(problem);
    else store.getState().edit((d) => connect(d, source, target));
  }, [store, onProblem]);

  const savePositions = useCallback((moved: PartNodeType[], mergeKey?: string) => {
    const spots = new Map(moved.map((node) => [node.id, node.position]));
    const hasMoved = ({ id, x, y }: { id: string; x: number; y: number }) => {
      const spot = spots.get(id);
      return spot !== undefined && (spot.x !== x || spot.y !== y);
    };
    store.getState().edit((d) => (d.parts.some(hasMoved) ? { ...d, parts: d.parts.map((part) => (hasMoved(part) ? { ...part, ...spots.get(part.id)! } : part)) } : d), mergeKey);
  }, [store]);

  const handleDrop = (event: DragEvent) => {
    const service = event.dataTransfer.getData(DRAG_TYPE);
    if (!service) return;
    event.preventDefault();
    const { x, y } = screenToFlowPosition({ x: event.clientX, y: event.clientY });
    const added = addPart(store.getState().design, service, x - HALF_PART.x, y - HALF_PART.y);
    store.getState().edit(() => added.design);
    store.getState().select({ type: "part", id: added.id });
  };

  return (
    <div ref={container} className="size-full" onKeyUp={(event) => { if (editable && event.key.startsWith("Arrow")) savePositions(getNodes() as PartNodeType[], "nudge"); }} onDragOver={(event) => { if (editable && event.dataTransfer.types.includes(DRAG_TYPE)) event.preventDefault(); }} onDrop={editable ? handleDrop : undefined}>
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={handleNodes} onEdgesChange={handleEdges} onConnect={handleConnect} onNodeDragStop={(_event, _node, moved) => savePositions(moved)} onBeforeDelete={handleDelete}
        onNodeClick={onPartClick && ((_event, node) => onPartClick(node.id))}
        onPaneClick={() => store.getState().select(null)}
        nodesDraggable={editable} nodesConnectable={editable} elementsSelectable={editable} nodesFocusable={editable} edgesFocusable={editable}
        deleteKeyCode={editable ? ["Backspace", "Delete"] : null}
        connectionRadius={36} minZoom={0.2} maxZoom={1.6} fitView fitViewOptions={FIT}
        zoomOnScroll={editable} preventScrolling={editable} panOnDrag={editable} zoomOnDoubleClick={false} zoomOnPinch={editable}
        multiSelectionKeyCode={null} selectionKeyCode={null}
      >
        <Background gap={24} size={1.6} />
        {editable && <Controls showInteractive={false} position="top-right" />}
      </ReactFlow>
    </div>
  );
}
