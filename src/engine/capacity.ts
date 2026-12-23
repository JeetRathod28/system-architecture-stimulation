import type { Graph } from "./graph";
import type { Flow, Part, PartKind, PartState, SimState } from "./types";

export const FAILOVER_SECONDS = 20;

const GLOBAL_KINDS: ReadonlySet<PartKind> = new Set(["client", "router", "shield", "cdn"]);
/** These cannot spread requests over several copies of a server by themselves. */
const SINGLE_TARGET_KINDS: ReadonlySet<PartKind> = new Set(["client", "shield", "cdn"]);
const SERVER_KINDS: ReadonlySet<PartKind> = new Set(["service", "worker"]);

const SERVICE_UNITS: Flow = { read: 1, write: 1, media: 4, bot: 1 };
const DATABASE_UNITS: Flow = { read: 1, write: 3, media: 2, bot: 1 };

export interface Capacity {
  up: boolean;
  healthy: number;
  /** Work units per second. For databases, one shard's primary. */
  units: number;
  /** Databases: the primary is gone and no replica has taken over yet. */
  readOnly: boolean;
  readers: number;
}

export function currentInstances(part: Part, state: PartState): number {
  return part.config.autoScale ? state.instances : part.config.instances;
}

/** Several servers without a load balancer: users only ever know one address. */
export function lacksBalancer(part: Part, graph: Graph): boolean {
  if (!SERVER_KINDS.has(part.kind)) return false;
  const callers = graph.incoming.get(part.id)!;
  return callers.length > 0 && callers.every((link) => SINGLE_TARGET_KINDS.has(graph.byId.get(link.source)!.kind));
}

function regionLost(part: Part, state: SimState): boolean {
  return state.regionDown && part.config.region === 1 && !GLOBAL_KINDS.has(part.kind);
}

/** Copies that are switched on, whether or not traffic can reach them. */
function runningCopies(part: Part, state: SimState): number {
  if (regionLost(part, state)) return 0;
  const own = state.parts[part.id];
  const total = currentInstances(part, own);
  const lostToZone = state.zoneDown && !part.config.managed ? Math.ceil(total / part.config.zones) : 0;
  return Math.max(0, total - own.failed - lostToZone);
}

/** Servers that run and cost money, but get no visitors because nothing sends any to them. */
export function unreachableCopies(part: Part, state: SimState, graph: Graph, healthy: number): number {
  return lacksBalancer(part, graph) ? runningCopies(part, state) - healthy : 0;
}

export function capacityOf(part: Part, state: SimState, graph: Graph): Capacity {
  const { config, kind } = part;
  const own = state.parts[part.id];
  const perCopy = config.capacity * config.size;
  const none: Capacity = { up: false, healthy: 0, units: 0, readOnly: false, readers: 0 };

  if (regionLost(part, state)) return none;
  const zoneLost = state.zoneDown && !config.managed;

  if (kind === "database") {
    const primaryLost = own.failed > 0 || zoneLost;
    if (!primaryLost) return { up: true, healthy: 1, units: perCopy, readOnly: false, readers: 1 + config.replicas };
    if (zoneLost && config.zones === 1) return none;
    const hasStandby = config.replicas > 0 || config.zones > 1 || config.managed;
    if (!hasStandby) return none;
    const readOnly = own.downFor < FAILOVER_SECONDS;
    const readers = readOnly ? config.replicas : Math.max(1, config.replicas);
    return { up: readers > 0, healthy: readers > 0 ? 1 : 0, units: perCopy, readOnly, readers };
  }

  if (kind === "function") return { up: true, healthy: own.activeFunctions, units: config.maxInstances * perCopy, readOnly: false, readers: 0 };
  if (kind === "stream") return { up: own.failed === 0, healthy: 1, units: config.partitions * perCopy, readOnly: false, readers: 0 };

  let healthy = runningCopies(part, state);
  if (lacksBalancer(part, graph)) healthy = own.failed > 0 ? 0 : Math.min(1, healthy);
  return { up: healthy > 0, healthy, units: healthy * perCopy, readOnly: false, readers: 0 };
}

function workUnits(part: Part, flow: Flow): number {
  const units = part.kind === "service" || part.kind === "worker" || part.kind === "function" ? SERVICE_UNITS : null;
  if (!units) return flow.read + flow.write + flow.media + flow.bot;
  return flow.read * units.read + flow.write * units.write + flow.media * units.media + flow.bot * units.bot;
}

/** Overloaded servers also waste effort on requests that time out, so useful work falls below capacity. */
function acceptedShare(load: number, wastesWork: boolean): number {
  if (load <= 1) return 1;
  return wastesWork ? 1 / (load * (1 + 0.5 * (load - 1))) : 1 / load;
}

export interface Workload {
  load: number;
  readShare: number;
  writeShare: number;
}

const DOWN_LOAD = 9.99;

export function workloadOf(part: Part, capacity: Capacity, flow: Flow, lookups: number): Workload {
  const demand = workUnits(part, flow) + lookups;
  if (!capacity.up) return { load: demand > 0 ? DOWN_LOAD : 0, readShare: 0, writeShare: 0 };
  if (part.kind === "database") return databaseWorkload(part, capacity, flow);
  const load = demand / capacity.units;
  const share = acceptedShare(load, SERVER_KINDS.has(part.kind));
  return { load, readShare: share, writeShare: share };
}

function databaseWorkload(part: Part, capacity: Capacity, flow: Flow): Workload {
  const { shards, hotKey } = part.config;
  const writes = capacity.readOnly ? 0 : flow.write * DATABASE_UNITS.write;
  const reads = flow.read * DATABASE_UNITS.read + flow.media * DATABASE_UNITS.media + flow.bot * DATABASE_UNITS.bot;
  const readsPerCopy = reads / capacity.readers;

  const coldShard = shards > 1 ? (1 - hotKey) / shards : 1;
  const hotShard = shards > 1 ? hotKey + coldShard : 1;
  const primaryDemand = (writes + readsPerCopy) / capacity.units;
  const replicaDemand = readsPerCopy / capacity.units;
  const acrossShards = (demand: number) =>
    hotShard * acceptedShare(demand * hotShard, true) + (1 - hotShard) * acceptedShare(demand * coldShard, true);

  const primaryShare = acrossShards(primaryDemand);
  const replicaShare = acrossShards(replicaDemand);
  return {
    load: primaryDemand * hotShard,
    readShare: (primaryShare + (capacity.readers - 1) * replicaShare) / capacity.readers,
    writeShare: capacity.readOnly ? 0 : primaryShare,
  };
}

/** Response time climbs gently at first, then steeply as spare capacity runs out. */
export function slowdown(load: number): number {
  return 1 + load ** 3 / (1 - Math.min(load, 0.95)) / Math.max(1, load ** 3);
}
