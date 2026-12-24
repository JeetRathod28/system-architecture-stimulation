"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import { useSimulator } from "@/components/simulator-context";
import { copiesOf } from "@/design/card";
import { ServiceLogo, useFace } from "@/components/ui/service-logo";
import { formatCount, formatRate } from "@/lib/format";
import { CopyTiles } from "./copy-tiles";
import type { Part, PartMetrics } from "@/engine/types";

export type PartNodeType = Node<{ partId: string; editable: boolean; hidden?: boolean }, "part">;

const NEARLY_FULL = 0.75;
/** Longer names are set smaller, so a single long word still fits the card. */
const LONG_NAME = 11;

export type Health = "idle" | "fine" | "busy" | "failing" | "down";

export function healthOf(m: PartMetrics | undefined): Health {
  if (!m) return "idle";
  if (!m.up) return "down";
  if (m.load > 1.001 || m.readOnly) return "failing";
  if (m.load > NEARLY_FULL) return "busy";
  return "fine";
}

const FRAME: Record<Health, string> = {
  idle: "border-rule",
  fine: "border-rule",
  busy: "border-warn-fill bg-warn-soft",
  failing: "border-danger bg-danger-soft",
  down: "border-danger border-dashed bg-danger-soft",
};
const BAR: Record<Health, string> = { idle: "bg-pencil", fine: "bg-pencil", busy: "bg-warn-fill", failing: "bg-danger", down: "bg-danger" };

function sizeLabel(part: Part, m: PartMetrics | undefined): string | null {
  const { config, kind } = part;
  const plural = (n: number, word: string) => `${formatCount(n)} ${word}${n === 1 ? "" : "s"}`;
  if (kind === "database") {
    if (config.shards > 1) return config.replicas > 0 ? `${plural(config.shards, "shard")}, ${plural(config.replicas, "replica")} each` : plural(config.shards, "shard");
    return config.replicas > 0 ? `1 primary, ${plural(config.replicas, "replica")}` : null;
  }
  if (kind === "stream") return plural(config.partitions, "partition");
  if (kind === "function") return m ? `${formatCount(m.healthyInstances)} running` : null;
  if (kind === "service" || kind === "worker") return plural(m?.totalInstances ?? config.instances, "server");
  if (kind === "cache") return plural(m?.totalInstances ?? config.instances, "node");
  return null;
}

function detail(part: Part, m: PartMetrics): string {
  if (!m.up) return m.idleInstances > 0 ? "Down, the rest are unreachable" : "Down";
  if (m.readOnly) return "No writes: replica taking over";
  if (part.kind === "queue" || (part.kind === "stream" && m.backlog >= 1)) return `${formatCount(m.backlog)} waiting`;
  if (part.kind === "cache" || part.kind === "cdn") return `${Math.round(m.hitRate * 100)}% hits`;
  if (part.kind === "shield" || (part.kind === "gateway" && m.blockedBots > 0)) return `${formatRate(m.blockedBots)} blocked`;
  if (["client", "router", "balancer", "gateway", "storage", "topic", "stream"].includes(part.kind)) return formatRate(m.handled);
  return m.load >= 2 ? `${m.load.toFixed(m.load < 10 ? 1 : 0)}× its limit` : `${Math.round(m.load * 100)}% busy`;
}

function PartNodeView({ data, selected }: NodeProps<PartNodeType>) {
  const part = useSimulator((state) => state.design.parts.find((item) => item.id === data.partId));
  const metrics = useSimulator((state) => state.metrics?.parts[data.partId]);
  if (!part) return null;
  if (data.hidden) return <HiddenCard part={part} />;
  return <PartCard part={part} metrics={metrics} selected={selected} editable={data.editable} />;
}

/** Only what an outsider would know: that the part exists. */
function HiddenCard({ part }: { part: Part }) {
  const face = useFace(part.service);
  return (
    <div className="min-h-25 w-41 cursor-pointer rounded-xl border-2 border-dashed border-pencil bg-paper p-2.5 hover:bg-marker-soft">
      <Handle type="target" position={Position.Left} isConnectable={false} className="is-fixed" />
      <div className="flex items-center gap-2.5">
        <ServiceLogo service={part.service} size={42} />
        <div className={`${face.short.length > LONG_NAME ? "text-[13px]" : "text-[15px]"} min-w-0 font-bold leading-tight`}>{face.short}</div>
      </div>
      <div className="mt-2 text-xs font-semibold text-pencil">Click to look inside</div>
      <Handle type="source" position={Position.Right} isConnectable={false} className="is-fixed" />
    </div>
  );
}

function PartCard({ part, metrics, selected, editable }: { part: Part; metrics: PartMetrics | undefined; selected: boolean; editable: boolean }) {
  const face = useFace(part.service);
  const health = healthOf(metrics);
  const size = sizeLabel(part, metrics);
  const showsLoad = ["service", "worker", "database", "cache", "function", "stream"].includes(part.kind);
  const copies = copiesOf(part, metrics?.totalInstances) + (metrics?.startingInstances ?? 0);
  const handle = editable ? "" : "is-fixed";
  return (
    <div className={`min-h-25 w-41 rounded-xl border-2 bg-paper p-2.5 ${FRAME[health]} ${selected ? "ring-3 ring-marker ring-offset-2 ring-offset-board" : ""}`}>
      {part.kind !== "client" && <Handle type="target" position={Position.Left} isConnectable={editable} className={handle} />}
      <div className="flex items-center gap-2.5">
        <ServiceLogo service={part.service} size={42} />
        <div className="min-w-0 leading-tight">
          <div className={`${face.short.length > LONG_NAME ? "text-[13px]" : "text-[15px]"} font-bold`}>{face.short}</div>
          {size && <div className="text-xs text-pencil">{size}</div>}
        </div>
      </div>
      {copies > 1 && <CopyTiles part={part} metrics={metrics} copies={copies} health={health} />}
      {metrics && (
        <div className="mt-2">
          <div className={`text-xs font-semibold tabular-nums ${health === "failing" || health === "down" ? "text-danger" : health === "busy" ? "text-warn" : "text-ink"}`}>
            {detail(part, metrics)}
            {metrics.breakerOpen && ", breaker open"}
          </div>
          {showsLoad && (
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-board">
              <div className={`h-full rounded-full transition-[width] duration-200 ${BAR[health]}`} style={{ width: `${Math.min(100, metrics.load * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      {part.kind !== "database" && part.kind !== "storage" && <Handle type="source" position={Position.Right} isConnectable={editable} className={handle} />}
    </div>
  );
}

export const PartNode = memo(PartNodeView);
