import type { Part, PartMetrics } from "@/engine/types";

/** How a part is drawn, shared by the canvas and by auto-layout so cards never overlap. */
export const MAX_TILES = 32;
/** Up to this many copies are drawn large. More are drawn small, so each one still gets its own logo. */
const LARGE_TILES = 8;
const PLAIN_HEIGHT = 100;

export const tilesAreLarge = (copies: number) => copies <= LARGE_TILES;

/** Copies worth drawing one by one. 1 means the part is shown as a single logo. */
export function copiesOf(part: Part, liveInstances = part.config.instances): number {
  const { kind, config } = part;
  if (kind === "service" || kind === "worker" || kind === "cache") return liveInstances;
  if (kind === "database") return config.shards * (1 + config.replicas);
  if (kind === "stream") return config.partitions;
  return 1;
}

export function cardHeight(part: Part): number {
  const copies = copiesOf(part);
  if (copies === 1) return PLAIN_HEIGHT;
  const [perRow, rowHeight] = tilesAreLarge(copies) ? [4, 38] : [8, 23];
  return PLAIN_HEIGHT + Math.ceil(Math.min(copies, MAX_TILES) / perRow) * rowHeight;
}

export type TileState = "working" | "idle" | "dead" | "starting";
export interface Tile {
  index: number;
  state: TileState;
}

const copyInShard = (index: number, part: Part) => index % (1 + part.config.replicas);

/** The primary, or the replica that was promoted after the primary failed. */
export function takesWrites(index: number, part: Part, m: PartMetrics | undefined): boolean {
  const copy = copyInShard(index, part);
  return m?.primaryLost ? copy === 1 && !m.readOnly : copy === 0;
}

/** Runs of equal copies in the order they are drawn. Counted, never listed, because there can be 100,000. */
function runsOf(part: Part, m: PartMetrics | undefined, copies: number): [TileState, number][] {
  if (!m) return [["working", copies]];
  if (part.kind === "stream" || part.kind === "database") return [[m.up ? "working" : "dead", copies]];
  const starting = Math.min(copies, m.startingInstances);
  const working = Math.min(copies - starting, m.healthyInstances);
  const idle = Math.min(copies - starting - working, m.idleInstances);
  const dead = copies - starting - working - idle;
  // Down with others still running means the one server people know is gone, so that one is drawn first.
  return m.up ? [["working", working], ["idle", idle], ["dead", dead], ["starting", starting]] : [["dead", dead], ["idle", idle], ["working", working], ["starting", starting]];
}

/** Which copies to draw. Never more than fit, and always at least one of each state. */
export function tilesFor(part: Part, m: PartMetrics | undefined, copies: number): { tiles: Tile[]; hidden: number; counts: Record<TileState, number> } {
  const counts: Record<TileState, number> = { working: 0, idle: 0, dead: 0, starting: 0 };
  const runs = runsOf(part, m, copies).filter(([, count]) => count > 0);
  const room = copies > MAX_TILES ? MAX_TILES - 1 : copies;
  const share = new Map(runs.map(([state]) => [state, 1]));
  let left = room - runs.length;
  // Trouble first: what is dead or starting matters more than one more healthy copy.
  for (const [state, count] of [...runs].sort(([a], [b]) => Number(a === "working") - Number(b === "working"))) {
    const extra = Math.min(left, count - 1);
    share.set(state, 1 + extra);
    left -= extra;
  }
  const tiles: Tile[] = [];
  let start = 0;
  for (const [state, count] of runs) {
    counts[state] += count;
    for (let i = 0; i < share.get(state)!; i++) tiles.push({ index: start + i, state });
    start += count;
  }
  if (part.kind === "database" && m?.up && m.primaryLost && part.config.replicas > 0) {
    for (const tile of tiles) if (copyInShard(tile.index, part) === 0) tile.state = "dead";
    counts.dead = part.config.shards;
    counts.working = copies - part.config.shards;
  }
  return { tiles, hidden: copies - tiles.length, counts };
}
