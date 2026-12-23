"use client";

import { BaseEdge, EdgeLabelRenderer, getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import { memo } from "react";
import { useSimulator } from "@/components/simulator-context";
import { formatRate } from "@/lib/format";
import { useReducedMotion } from "@/lib/preferences";
import { TRAFFIC_CLASSES, type Flow, type TrafficClass } from "@/engine/types";
import { TrafficMark } from "./traffic-mark";

export type FlowEdgeType = Edge<{ carries: string }, "flow">;

const MAX_DOTS = 3;
const TRIP_SECONDS = 2.4;

/** 0 to 3 dots on a log scale, so 100/s and 1M/s both read well and the browser never draws too many. */
function dotsFor(rate: number): number {
  return rate < 0.5 ? 0 : Math.min(MAX_DOTS, Math.max(1, Math.ceil(Math.log10(rate + 1) / 1.8)));
}

const totalOf = (flow: Flow | undefined) => (flow ? flow.read + flow.write + flow.media + flow.bot : 0);

function FlowEdgeView({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, data }: EdgeProps<FlowEdgeType>) {
  // Strings change only when the picture must, so most ticks redraw nothing here.
  const dots = useSimulator((state) => TRAFFIC_CLASSES.map((c) => dotsFor(state.metrics?.links[id]?.[c] ?? 0)).join(""));
  const thickness = useSimulator((state) => Math.round(1.5 + Math.log10(totalOf(state.metrics?.links[id]) + 1)));
  const rate = useSimulator((state) => formatRate(totalOf(state.metrics?.links[id])));
  const reducedMotion = useReducedMotion();
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });

  const marks: { traffic: TrafficClass; delay: number }[] = TRAFFIC_CLASSES.flatMap((traffic, row) =>
    Array.from({ length: Number(dots[row]) }, (_, i) => ({ traffic, delay: ((i + row * 0.23) / Number(dots[row])) * TRIP_SECONDS })),
  );
  const label = [data?.carries && data.carries !== "all" ? `${data.carries} only` : "", reducedMotion || selected ? rate : ""].filter(Boolean).join(", ");

  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={24} style={{ stroke: selected ? "var(--color-marker)" : "#8fa1b9", strokeWidth: thickness, strokeOpacity: selected ? 1 : 0.55 }} />
      {!reducedMotion && marks.map(({ traffic, delay }, i) => (
        <g key={`${traffic}-${i}`}>
          <TrafficMark traffic={traffic} />
          <animateMotion dur={`${TRIP_SECONDS}s`} begin={`${-delay}s`} repeatCount="indefinite" path={path} />
        </g>
      ))}
      {label && (
        <EdgeLabelRenderer>
          <div className="pointer-events-none absolute rounded bg-paper px-1.5 text-xs font-semibold text-pencil" style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}>{label}</div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const FlowEdge = memo(FlowEdgeView);
