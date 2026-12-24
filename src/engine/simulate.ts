import { capacityOf, currentInstances, slowdown, unreachableCopies, workloadOf, type Capacity, type Workload } from "./capacity";
import { graphOf, type Graph } from "./graph";
import { isAsync, plansFor, type Call, type Plans } from "./routing";
import {
  TRAFFIC_CLASSES,
  type Design, type Flow, type Link, type Metrics, type Part, type PartMetrics, type PartState,
  type SimEvent, type SimState, type Traffic, type TrafficClass,
} from "./types";
import { MAX_RPS } from "./defaults";

/** Long chains of retries multiply. Past an hour the exact number means nothing, and it must stay a number. */
const MAX_LATENCY_MS = 3_600_000;

const SCALE_TARGET = 0.6;
const SCALE_IN_BELOW = 0.3;
const SCALE_IN_COOLDOWN = 60;
const CACHE_WARM_SECONDS = 30;
const BREAKER_OPENS_BELOW = 0.6;
const BREAKER_OPEN_SECONDS = 10;
const BREAKER_TRIAL_SHARE = 0.05;
const COLD_START_MS = 400;
const TIMEOUT_MS = 1000;
const STRICTNESS_HURTS_USERS_ABOVE = 0.7;
const BOTTLENECK_LOAD = 0.7;
const DATABASE_WRITE_UNITS = 3;
/** Less than one message is rounding, not a queue. */
const MESSAGES_WAITING = 1;
const QUEUE_KEY = "queue";

const emptyFlow = (): Flow => ({ read: 0, write: 0, media: 0, bot: 0 });
const total = (flow: Flow) => flow.read + flow.write + flow.media + flow.bot;

function newPartState(part: Part): PartState {
  return {
    instances: part.config.instances,
    failed: 0,
    pending: [],
    replacements: [],
    lastScaleAt: 0,
    downFor: 0,
    warmth: 1,
    backlog: {},
    drained: {},
    success: 1,
    acceptance: 1,
    breakerUntil: 0,
    activeFunctions: 1,
  };
}

export function createState(design: Design, traffic: Traffic): SimState {
  return {
    time: 0,
    traffic,
    spike: null,
    zoneDown: false,
    regionDown: false,
    parts: Object.fromEntries(design.parts.map((part) => [part.id, newPartState(part)])),
  };
}

/** Keeps running state when parts are added or removed mid-simulation. */
export function syncState(design: Design, state: SimState): SimState {
  return { ...state, parts: Object.fromEntries(design.parts.map((part) => [part.id, state.parts[part.id] ?? newPartState(part)])) };
}

export function applyEvent(state: SimState, event: SimEvent, design?: Design): SimState {
  switch (event.type) {
    case "failKind": {
      const victim = design?.parts.find((part) => part.kind === event.kind);
      return victim ? applyEvent(state, { type: "fail", partId: victim.id, count: 1 }) : state;
    }
    case "traffic":
      return { ...state, traffic: { ...state.traffic, usersRps: Math.min(MAX_RPS, event.usersRps) } };
    case "bots":
      return { ...state, traffic: { ...state.traffic, botRps: Math.min(MAX_RPS, event.botRps) } };
    case "mix":
      return { ...state, traffic: { ...state.traffic, mediaShare: event.mediaShare } };
    case "spike":
      return { ...state, spike: { multiplier: event.multiplier, until: state.time + event.seconds } };
    case "zone":
      return { ...state, zoneDown: event.down };
    case "region":
      return { ...state, regionDown: event.down };
    case "fail":
    case "repair": {
      const part = state.parts[event.partId];
      if (!part) return state;
      const next = event.type === "fail" ? { ...part, failed: part.failed + event.count } : { ...part, failed: 0, replacements: [] };
      return { ...state, parts: { ...state.parts, [event.partId]: next } };
    }
  }
}

/** One part's results within a single tick. */
interface Tick {
  arriving: Flow;
  lookups: number;
  capacity: Capacity;
  workload: Workload;
  plans: Plans;
  blocked: Flow;
  latency: number;
  coldStarts: number;
}

interface Outcome {
  ok: Flow;
  blocked: Flow;
  latency: Flow;
}

/** Total attempts per request when a share `failure` of attempts fails. */
function attempts(failure: number, retries: number): number {
  let sum = 1;
  for (let i = 1; i <= retries; i++) sum += failure ** i;
  return sum;
}

function offeredBy(client: Part, design: Design, state: SimState): Flow {
  const shares = design.parts.reduce((sum, part) => sum + (part.kind === "client" ? part.config.trafficShare : 0), 0);
  const share = shares > 0 ? client.config.trafficShare / shares : 0;
  const users = state.traffic.usersRps * share * (state.spike?.multiplier ?? 1);
  const { writeShare } = client.config;
  const mediaShare = Math.min(1 - writeShare, state.traffic.mediaShare ?? client.config.mediaShare);
  return {
    read: users * (1 - writeShare - mediaShare),
    write: users * writeShare,
    media: users * mediaShare,
    bot: state.traffic.botRps * share,
  };
}

/** Share of each class turned away by firewall rules and rate limits. */
function filteredShare(part: Part, arriving: Flow): Flow {
  const { strictness, blockPower, rateLimit } = part.config;
  const bot = blockPower * Math.sqrt(strictness);
  const user = blockPower > 0 ? Math.max(0, strictness - STRICTNESS_HURTS_USERS_ABOVE) * 0.15 : 0;
  const share: Flow = { read: user, write: user, media: user, bot };
  if (rateLimit === 0) return share;

  const bots = arriving.bot * (1 - bot);
  const users = (arriving.read + arriving.write + arriving.media) * (1 - user);
  const excess = Math.max(0, bots + users - rateLimit);
  // Bots send far more per address than people do, so per-address limits hit them first.
  const botsShed = Math.min(bots, excess);
  const usersKept = users > 0 ? 1 - (excess - botsShed) / users : 1;
  const botsKept = bots > 0 ? 1 - botsShed / bots : 1;
  const user2 = 1 - (1 - user) * usersKept;
  return { read: user2, write: user2, media: user2, bot: 1 - (1 - bot) * botsKept };
}

const acceptedShareOf = (workload: Workload, traffic: TrafficClass) => (traffic === "write" ? workload.writeShare : workload.readShare);

function breakerIsOpen(caller: Part, target: PartState, time: number): boolean {
  return caller.config.breaker && time < target.breakerUntil;
}

/** Extra load from retries, or almost none while a breaker is open. */
function callFactor(caller: Part, target: PartState, time: number): number {
  if (breakerIsOpen(caller, target, time)) return BREAKER_TRIAL_SHARE;
  if (caller.kind === "client") return 1;
  return attempts(1 - target.success, caller.config.retries);
}

/** Everyone gets an equal part, and whatever a quiet source does not need goes to the others. */
function fairShare(total: number, others: number[]): number {
  let left = total;
  let sharers = others.length + 1;
  for (const wanted of [...others].sort((a, b) => a - b)) {
    if (wanted > left / sharers) break;
    left -= wanted;
    sharers--;
  }
  return left / sharers;
}

/** What a source is expected to send: last tick's rate, or all it can when it has messages waiting. */
function expectedFrom(link: Link, most: number, state: SimState): number {
  const { backlog, drained } = state.parts[link.source];
  return (backlog[link.id] ?? backlog[QUEUE_KEY] ?? 0) > MESSAGES_WAITING ? most : (drained[link.id] ?? 0);
}

/** Messages a queue may hand to one consumer this tick, per second. */
function consumerLimit(source: Part, link: Link, state: SimState, graph: Graph, linkFlows: Record<string, Flow>): number {
  const consumer = graph.byId.get(link.target)!;
  const capacity = capacityOf(consumer, state, graph);
  if (!capacity.up || capacity.readOnly) return 0;
  const others = graph.incoming.get(consumer.id)!.filter((other) => other.id !== link.id && isAsync(graph.byId.get(other.source)!.kind));
  let units = capacity.units;
  if (consumer.kind === "database") units = (units * consumer.config.shards) / DATABASE_WRITE_UNITS;
  // Sources handled earlier in this tick have already used some of it.
  const unused = Math.max(0, units - others.reduce((sum, other) => sum + linkFlows[other.id].write, 0));
  // Each partition feeds one server at a time, so a stream may be unable to use them all.
  const mostFrom = (sender: Part) =>
    sender.kind === "stream" && (consumer.kind === "worker" || consumer.kind === "service") ? (units * Math.min(capacity.healthy, sender.config.partitions)) / capacity.healthy : units;
  const expected = others.map((other) => expectedFrom(other, mostFrom(graph.byId.get(other.source)!), state));
  return Math.min(unused, mostFrom(source), fairShare(units, expected));
}

function drainMessages(part: Part, accepted: number, own: PartState, state: SimState, graph: Graph, linkFlows: Record<string, Flow>, dt: number) {
  const links = graph.outgoing.get(part.id)!;
  const sent = new Map<string, number>();
  const backlog: Record<string, number> = {};
  if (part.kind === "topic") {
    for (const link of links) sent.set(link.id, accepted);
    return { sent, backlog };
  }
  const limits = links.map((link) => consumerLimit(part, link, state, graph, linkFlows));
  if (part.kind === "queue") {
    const waiting = (own.backlog[QUEUE_KEY] ?? 0) + accepted * dt;
    const limit = limits.reduce((sum, value) => sum + value, 0);
    const rate = Math.min(waiting / dt, limit);
    links.forEach((link, i) => sent.set(link.id, limit > 0 ? (rate * limits[i]) / limit : 0));
    backlog[QUEUE_KEY] = Math.max(0, waiting - rate * dt);
    return { sent, backlog };
  }
  links.forEach((link, i) => {
    const waiting = (own.backlog[link.id] ?? 0) + accepted * dt;
    const rate = Math.min(waiting / dt, limits[i]);
    sent.set(link.id, rate);
    backlog[link.id] = Math.max(0, waiting - rate * dt);
  });
  return { sent, backlog };
}

function resolveCall(caller: Part, { link, share }: Call, traffic: TrafficClass, outcomes: Map<string, Outcome>, state: SimState) {
  const outcome = outcomes.get(link.target)!;
  const target = state.parts[link.target];
  const open = breakerIsOpen(caller, target, state.time);
  const ok = outcome.ok[traffic];
  const blocked = outcome.blocked[traffic];
  const reach = open ? BREAKER_TRIAL_SHARE : 1;
  const tries = open || caller.kind === "client" ? 1 : attempts(1 - ok - blocked, caller.config.retries);
  return {
    share,
    ok: ok * tries * reach,
    blocked: blocked * tries * reach,
    latency: outcome.latency[traffic] * tries * reach,
  };
}

function outcomeOf(part: Part, tick: Tick, outcomes: Map<string, Outcome>, state: SimState): Outcome {
  const result: Outcome = { ok: emptyFlow(), blocked: emptyFlow(), latency: emptyFlow() };
  for (const traffic of TRAFFIC_CLASSES) {
    const { local, split, needs, lookups } = tick.plans[traffic];
    let ok = local;
    let blocked = 0;
    let latency = tick.latency;
    for (const call of split.map((c) => resolveCall(part, c, traffic, outcomes, state))) {
      ok += call.share * call.ok;
      blocked += call.share * call.blocked;
      latency += call.share * call.latency;
    }
    let slowestNeed = 0;
    for (const call of needs.map((c) => resolveCall(part, c, traffic, outcomes, state))) {
      ok *= 1 - Math.min(1, call.share) * (1 - call.ok);
      slowestNeed = Math.max(slowestNeed, call.share * call.latency);
    }
    for (const { link, share } of lookups) latency += share * outcomes.get(link.target)!.latency.read;
    const passed = 1 - tick.blocked[traffic];
    const accepted = passed * acceptedShareOf(tick.workload, traffic);
    result.ok[traffic] = Math.min(1, accepted * ok);
    result.blocked[traffic] = tick.blocked[traffic] + accepted * blocked;
    result.latency[traffic] = Math.min(MAX_LATENCY_MS, latency + slowestNeed);
  }
  return result;
}

type Scaling = Pick<PartState, "instances" | "failed" | "pending" | "replacements" | "lastScaleAt">;

const readyCount = (batches: PartState["pending"], time: number) => batches.reduce((sum, batch) => sum + (batch.readyAt <= time ? batch.count : 0), 0);

/** Auto scaling also keeps the number of servers up: each crashed one is replaced after the start-up delay. */
function replaceCrashed(part: Part, own: PartState, time: number): Pick<PartState, "failed" | "replacements"> {
  const failed = Math.max(0, Math.min(own.failed, own.instances) - readyCount(own.replacements, time));
  const replacements = own.replacements.filter((batch) => batch.readyAt > time);
  const missing = failed - replacements.reduce((sum, batch) => sum + batch.count, 0);
  return { failed, replacements: missing > 0 ? [...replacements, { readyAt: time + part.config.bootSeconds, count: missing }] : replacements };
}

function scale(part: Part, own: PartState, { load }: Workload, up: boolean, time: number): Scaling {
  const { autoScale, minInstances, maxInstances, bootSeconds, instances: fixed } = part.config;
  if (!autoScale) return { instances: fixed, failed: own.failed, pending: [], replacements: [], lastScaleAt: own.lastScaleAt };

  const crashed = replaceCrashed(part, own, time);
  const ready = readyCount(own.pending, time);
  let pending = own.pending.filter((batch) => batch.readyAt > time);
  let instances = Math.min(maxInstances, Math.max(minInstances, own.instances + ready));
  let lastScaleAt = ready > 0 ? time : own.lastScaleAt;
  // The load is carried by the servers that have not crashed, so only those say how many are needed.
  const carrying = instances - Math.min(own.failed, instances);
  const wanted = Math.min(maxInstances, Math.max(minInstances, Math.ceil((carrying * load) / SCALE_TARGET - 1e-9)));

  // `ready` servers have not taken traffic yet, so this tick's load would overstate the need.
  // With nothing running there is no load to measure.
  if (up && load > SCALE_TARGET && pending.length === 0 && ready === 0 && wanted > instances) {
    pending = [{ readyAt: time + bootSeconds, count: wanted - instances }];
    lastScaleAt = time;
  } else if (up && load < SCALE_IN_BELOW && pending.length === 0 && crashed.failed === 0 && time - lastScaleAt > SCALE_IN_COOLDOWN && wanted < instances) {
    instances = wanted;
    lastScaleAt = time;
  }
  return { instances, ...crashed, pending, lastScaleAt };
}

function hourlyCost(part: Part, own: PartState, arriving: number): number {
  const { config, kind } = part;
  let units = currentInstances(part, own);
  if (kind === "database") units = config.shards * (1 + config.replicas);
  if (kind === "stream") units = config.partitions;
  return units * config.size * config.hourlyCost + (arriving * 3600 * config.requestCost) / 1e6;
}

function overallSuccess(arriving: Flow, outcome: Outcome): number {
  const all = total(arriving);
  if (all === 0) return 1;
  // Being blocked on purpose is not a fault, so it must not trigger retries.
  return TRAFFIC_CLASSES.reduce((sum, c) => sum + arriving[c] * Math.min(1, outcome.ok[c] + outcome.blocked[c]), 0) / all;
}

export function step(design: Design, previous: SimState, dt: number): { state: SimState; metrics: Metrics } {
  const graph = graphOf(design);
  const time = previous.time + dt;
  const spike = previous.spike && previous.time < previous.spike.until ? previous.spike : null;
  const state: SimState = { ...previous, spike };
  const ticks = new Map<string, Tick>();
  const inbox = new Map(design.parts.map((part) => [part.id, { flow: emptyFlow(), lookups: 0 }]));
  const linkFlows: Record<string, Flow> = Object.fromEntries(design.links.map((link) => [link.id, emptyFlow()]));
  const backlogs = new Map<string, Record<string, number>>();
  const offered = new Map<string, Flow>();

  // Forward: push traffic from users towards the data.
  for (const part of graph.order) {
    const own = state.parts[part.id];
    const box = inbox.get(part.id)!;
    if (part.kind === "client") {
      const demand = offeredBy(part, design, state);
      offered.set(part.id, demand);
      const tries = attempts(1 - own.success, part.config.retries);
      for (const c of TRAFFIC_CLASSES) box.flow[c] = demand[c] * (c === "bot" ? 1 : tries);
    }

    const capacity = capacityOf(part, state, graph);
    const blocked = filteredShare(part, box.flow);
    const workload = workloadOf(part, capacity, box.flow, box.lookups);
    const plans = plansFor(part, state, graph);
    const busyFunctions = Math.min(part.config.maxInstances, Math.ceil((workload.load * part.config.maxInstances) || 0));
    const coldStarts = part.kind === "function" && busyFunctions > 0 ? Math.max(0, busyFunctions - own.activeFunctions) / busyFunctions : 0;
    const latency = capacity.up ? part.config.latency * slowdown(workload.load) + coldStarts * COLD_START_MS : TIMEOUT_MS;
    ticks.set(part.id, { arriving: box.flow, lookups: box.lookups, capacity, workload, plans, blocked, latency, coldStarts });

    const accepted = (c: TrafficClass) => box.flow[c] * (1 - blocked[c]) * acceptedShareOf(workload, c);

    if (isAsync(part.kind)) {
      const messages = TRAFFIC_CLASSES.reduce((sum, c) => sum + accepted(c), 0);
      const { sent, backlog } = drainMessages(part, messages, own, state, graph, linkFlows, dt);
      backlogs.set(part.id, backlog);
      for (const link of graph.outgoing.get(part.id)!) {
        const rate = sent.get(link.id) ?? 0;
        linkFlows[link.id].write += rate;
        inbox.get(link.target)!.flow.write += rate;
      }
      continue;
    }

    for (const c of TRAFFIC_CLASSES) {
      const amount = accepted(c);
      if (amount === 0) continue;
      for (const { link, share } of [...plans[c].split, ...plans[c].needs]) {
        const rate = amount * share * callFactor(part, state.parts[link.target], state.time);
        linkFlows[link.id][c] += rate;
        inbox.get(link.target)!.flow[c] += rate;
      }
      for (const { link, share } of plans[c].lookups) {
        linkFlows[link.id][c] += amount * share;
        inbox.get(link.target)!.lookups += amount * share;
      }
    }
  }

  // Backward: work out what users experienced from what each dependency managed.
  const outcomes = new Map<string, Outcome>();
  for (const part of [...graph.order].reverse()) outcomes.set(part.id, outcomeOf(part, ticks.get(part.id)!, outcomes, state));

  // Failed messages go back in the queue instead of being lost.
  for (const [id, backlog] of backlogs) {
    if (graph.byId.get(id)!.kind === "topic") continue;
    for (const link of graph.outgoing.get(id)!) {
      const key = link.id in backlog ? link.id : QUEUE_KEY;
      backlog[key] += linkFlows[link.id].write * (1 - outcomes.get(link.target)!.ok.write) * dt;
    }
  }

  const nextParts: Record<string, PartState> = {};
  const partMetrics: Record<string, PartMetrics> = {};
  let cost = 0;
  for (const part of design.parts) {
    const own = state.parts[part.id];
    const tick = ticks.get(part.id)!;
    const outcome = outcomes.get(part.id)!;
    const { arriving, capacity, workload } = tick;
    const success = overallSuccess(arriving, outcome);
    const backlog = backlogs.get(part.id) ?? {};
    const waiting = Math.max(0, ...Object.values(backlog));
    const lostPrimary = part.kind === "database" && (own.failed > 0 || (state.zoneDown && !part.config.managed));
    const breakerOpen = previous.time < own.breakerUntil;
    const trips = !breakerOpen && total(arriving) > 0 && success < BREAKER_OPENS_BELOW;
    const scaling = scale(part, own, workload, capacity.up, time);

    nextParts[part.id] = {
      ...own,
      ...scaling,
      downFor: !capacity.up || lostPrimary ? own.downFor + dt : 0,
      warmth: capacity.up ? Math.min(1, own.warmth + dt / CACHE_WARM_SECONDS) : 0,
      backlog,
      drained: backlogs.has(part.id) ? Object.fromEntries(graph.outgoing.get(part.id)!.map((link) => [link.id, linkFlows[link.id].write])) : {},
      success,
      acceptance: capacity.up ? workload.readShare : 1,
      breakerUntil: trips ? time + BREAKER_OPEN_SECONDS : own.breakerUntil,
      activeFunctions: Math.max(1, Math.ceil(workload.load * part.config.maxInstances) || 0),
    };

    const work = total(arriving) + tick.lookups;
    const passing = TRAFFIC_CLASSES.reduce((sum, c) => sum + arriving[c] * (1 - tick.blocked[c]) * acceptedShareOf(workload, c), 0);
    const blockedTotal = TRAFFIC_CLASSES.reduce((sum, c) => sum + arriving[c] * tick.blocked[c], 0);
    const blockedBots = arriving.bot * tick.blocked.bot;
    const lookupsHandled = tick.lookups * workload.readShare;
    const isServer = part.kind === "service" || part.kind === "worker";
    const protectedByBreaker = graph.incoming.get(part.id)!.some((link) => breakerIsOpen(graph.byId.get(link.source)!, own, previous.time));
    partMetrics[part.id] = {
      arriving,
      handled: passing + lookupsHandled,
      load: workload.load,
      up: capacity.up,
      healthyInstances: capacity.healthy,
      totalInstances: isServer || part.kind === "cache" ? currentInstances(part, own) : capacity.healthy,
      idleInstances: unreachableCopies(part, state, graph, capacity.healthy),
      primaryLost: lostPrimary,
      readOnly: capacity.readOnly,
      startingInstances: [...scaling.pending, ...scaling.replacements].reduce((sum, batch) => sum + batch.count, 0),
      failedRps: Math.max(0, work - blockedTotal - passing - lookupsHandled),
      blockedBots,
      blockedUsers: blockedTotal - blockedBots,
      backlog: waiting,
      latency: tick.latency,
      hitRate: capacity.up ? (part.kind === "cdn" || part.kind === "cache" ? part.config.hitRate * own.warmth : 0) : 0,
      success,
      breakerOpen: protectedByBreaker,
    };
    cost += hourlyCost(part, own, work);
  }

  const metrics = summarise(graph, outcomes, offered, partMetrics, linkFlows, time, cost);
  return { state: { ...state, time, parts: nextParts }, metrics };
}

const USER_CLASSES = ["read", "write", "media"] as const;

function summarise(
  graph: Graph,
  outcomes: Map<string, Outcome>,
  offeredByClient: Map<string, Flow>,
  parts: Record<string, PartMetrics>,
  links: Record<string, Flow>,
  time: number,
  cost: number,
): Metrics {
  const offered = emptyFlow();
  const users = { offered: 0, served: 0, failed: 0, blocked: 0 };
  const bots = { offered: 0, blocked: 0 };
  let latencySum = 0;

  for (const [id, demand] of offeredByClient) {
    const outcome = outcomes.get(id)!;
    const { retries } = graph.byId.get(id)!.config;
    for (const c of TRAFFIC_CLASSES) offered[c] += demand[c];
    bots.offered += demand.bot;
    bots.blocked += demand.bot * outcome.blocked.bot;
    for (const c of USER_CLASSES) {
      const tries = attempts(Math.max(0, 1 - outcome.ok[c] - outcome.blocked[c]), retries);
      const served = demand[c] * Math.min(1, outcome.ok[c] * tries);
      const blocked = Math.min(demand[c] - served, demand[c] * outcome.blocked[c] * tries);
      users.offered += demand[c];
      users.served += served;
      users.blocked += blocked;
      users.failed += Math.max(0, demand[c] - served - blocked);
      latencySum += demand[c] * outcome.latency[c] * tries;
    }
  }

  let bottleneck: string | null = null;
  let worst = 0;
  for (const part of graph.order) {
    const { load } = parts[part.id];
    if (part.kind !== "client" && load > worst) {
      worst = load;
      bottleneck = part.id;
    }
  }
  const latency = users.offered > 0 ? latencySum / users.offered : 0;
  return {
    time,
    offered,
    users,
    bots,
    successRate: users.offered > 0 ? users.served / users.offered : 1,
    latency,
    // An estimate: the slow tail stretches as the busiest part fills up.
    p95: latency * (1.5 + 1.5 * Math.min(1, worst)),
    backlog: Math.max(0, ...Object.values(parts).map((part) => part.backlog)),
    hourlyCost: cost,
    bottleneck: worst > BOTTLENECK_LOAD ? bottleneck : null,
    parts,
    links,
  };
}
