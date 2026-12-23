import { ServiceLogo } from "@/components/ui/service-logo";
import { takesWrites, tilesAreLarge, tilesFor, type TileState } from "@/design/card";
import type { Part, PartMetrics } from "@/engine/types";

const TILE: Record<TileState, string> = {
  working: "",
  idle: "opacity-35 grayscale",
  dead: "opacity-40 grayscale",
  starting: "animate-pulse opacity-50",
};
const LARGE = 26;
const SMALL = 15;

/** Every server, shard, replica or partition drawn as its own thing, so "add one" is something you can see. */
export function CopyTiles({ part, metrics, copies, health }: { part: Part; metrics: PartMetrics | undefined; copies: number; health: string }) {
  const large = tilesAreLarge(copies);
  const size = large ? LARGE : SMALL;
  const { tiles, hidden, counts } = tilesFor(part, metrics, copies);
  const summary = (["working", "idle", "starting", "dead"] as const).filter((state) => counts[state] > 0).map((state) => `${counts[state]} ${state}`).join(", ");
  const bar = health === "failing" ? "bg-danger" : health === "busy" ? "bg-warn-fill" : "bg-pencil";

  return (
    <div role="img" aria-label={summary} className={`mt-2 grid ${large ? "grid-cols-4 gap-1.5" : "grid-cols-8 gap-[3px]"}`}>
      {tiles.map(({ index, state }) => (
        <span key={index} className={`relative block ${large ? "h-8" : "h-5"}`} style={{ width: size }}>
          {part.kind === "stream" ? <Lane busy={state === "working"} size={size} /> : <span className={`block ${TILE[state]}`}><ServiceLogo service={part.service} size={size} /></span>}
          {state === "dead" && <svg viewBox="0 0 26 26" width={size} height={size} className="absolute left-0 top-0"><path d="M5 5 L21 21 M21 5 L5 21" strokeWidth={5} strokeLinecap="round" className="stroke-danger" /></svg>}
          {part.kind === "database" && state !== "dead" && <Role writes={takesWrites(index, part, metrics)} large={large} />}
          {(part.kind === "service" || part.kind === "worker" || part.kind === "cache") && state === "working" && (
            <span className="absolute inset-x-0 bottom-0 h-[3px] overflow-hidden rounded-full bg-board">
              <span className={`block h-full ${bar}`} style={{ width: `${Math.min(100, (metrics?.load ?? 0) * 100)}%` }} />
            </span>
          )}
        </span>
      ))}
      {hidden > 0 && <span className="grid h-4 place-items-center rounded bg-ink text-[8px] font-bold text-white">+{hidden}</span>}
    </div>
  );
}

/** Same colours as the traffic marks: purple takes writes, blue only answers reads. */
function Role({ writes, large }: { writes: boolean; large: boolean }) {
  if (large) return <span className="absolute -bottom-0.5 inset-x-0 text-center text-[9px] font-bold leading-none">{writes ? "write" : "read"}</span>;
  return <span className={`absolute inset-x-0 bottom-0 h-[3px] rounded-full ${writes ? "bg-write" : "bg-read"}`} />;
}

function Lane({ busy, size }: { busy: boolean; size: number }) {
  return (
    <span className="flex items-center gap-px rounded border border-rule bg-board px-0.5" style={{ width: size, height: size }}>
      {[0, 1, 2].map((i) => <span key={i} className={`h-1/2 flex-1 rounded-[1px] ${busy ? "bg-write" : "bg-rule"}`} />)}
    </span>
  );
}
