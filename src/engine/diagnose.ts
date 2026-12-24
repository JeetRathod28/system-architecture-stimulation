import { lacksBalancer } from "./capacity";
import { clampConfig, LIMITS } from "./defaults";
import { graphOf, type Graph } from "./graph";
import { isAsync } from "./routing";
import type { Design, LinkCarries, Metrics, Part, PartConfig, PartMetrics, SimEvent } from "./types";

export type Edit =
  | { type: "config"; partId: string; patch: Partial<PartConfig> }
  /** Everything that called the part now goes through the new one. */
  | { type: "insertBefore"; partId: string; service: string; patch?: Partial<PartConfig> }
  /** The new part takes over everything the part called. */
  | { type: "insertAfter"; partId: string; service: string; patch?: Partial<PartConfig> }
  /** Does nothing if a part with this id exists, so a learner may add it by hand first. */
  | { type: "add"; id: string; service: string; patch?: Partial<PartConfig> }
  | { type: "remove"; partId: string }
  /** Also changes what an existing link carries. */
  | { type: "link"; source: string; target: string; carries?: LinkCarries }
  | { type: "unlink"; source: string; target: string }
  /** The new part is called by all the listed parts. */
  | { type: "attach"; callers: string[]; service: string; patch?: Partial<PartConfig> };

export interface Fix {
  label: string;
  tradeoff: string;
  edits: Edit[];
  events?: SimEvent[];
}

export interface Finding {
  id: string;
  severity: "critical" | "warning" | "tip";
  partId: string | null;
  title: string;
  evidence: string;
  why: string;
  fixes: Fix[];
}

const BUSY = 0.85;
const COMFORTABLE = 0.6;
const NOTICEABLE_BACKLOG = 50;

const percent = (value: number) => `${Math.round(value * 100)}%`;
const count = (value: number) => Math.round(value).toLocaleString("en-US");
const times = (value: number) => `${Math.ceil(value)}`;

interface Context {
  graph: Graph;
  metrics: Metrics;
  nameOf: (part: Part) => string;
}

const config = (partId: string, patch: Partial<PartConfig>): Edit => ({ type: "config", partId, patch });
/** Auto-scaled parts ignore the fixed number of servers, so their minimum is raised instead. */
function runServers(part: Part, wanted: number): Partial<PartConfig> {
  const maxInstances = Math.max(part.config.maxInstances, wanted);
  return part.config.autoScale ? { minInstances: wanted, maxInstances } : { instances: wanted, maxInstances };
}

/** Whatever took the part down: its own crash, or the place it runs in. */
const repairs = (part: Part): SimEvent[] => [{ type: "repair", partId: part.id }, { type: "zone", down: false }, { type: "region", down: false }];

/** Several copies are only useful when something shares the requests between them. */
function balancerFor(part: Part, graph: Graph): Edit[] {
  return lacksBalancer(part, graph) ? [{ type: "insertBefore", partId: part.id, service: "elb" }] : [];
}

const isServer = (part: Part) => part.kind === "service" || part.kind === "worker";

function callersOf(part: Part, graph: Graph): Part[] {
  return graph.incoming.get(part.id)!.map((link) => graph.byId.get(link.source)!);
}

const isCompute = (part: Part) => isServer(part) || part.kind === "function";

/** Being busy is normal for these: they take messages as fast as they can, and the queue shows whether that is enough. A topic does not wait, so it does not count. */
function onlyReadsMessages(part: Part, graph: Graph): boolean {
  const callers = callersOf(part, graph);
  return callers.length > 0 && callers.every((caller) => caller.kind === "queue" || caller.kind === "stream");
}

/** Most serious first. Pure: the same design and metrics always give the same advice. */
export function diagnose(design: Design, metrics: Metrics, nameOf: (part: Part) => string): Finding[] {
  const context: Context = { graph: graphOf(design), metrics, nameOf };
  const findings = design.parts.flatMap((part) => findingsFor(part, metrics.parts[part.id], context))
    .map((finding) => ({ ...finding, fixes: finding.fixes.filter((fix) => changesSomething(fix, context.graph)) }));
  if (metrics.successRate < 0.99 && findings.every((finding) => finding.severity === "tip")) findings.push(unexplained(context));
  const rank = { critical: 0, warning: 1, tip: 2 };
  const loadOf = (finding: Finding) => (finding.partId ? (metrics.parts[finding.partId]?.load ?? 0) : 0);
  return findings.sort((a, b) => rank[a.severity] - rank[b.severity] || loadOf(b) - loadOf(a));
}

/** A part may already be at its largest setting. */
function changesSomething({ edits, events }: Fix, graph: Graph): boolean {
  if (events && events.length > 0) return true;
  return edits.some((edit) => {
    if (edit.type !== "config") return true;
    const before = graph.byId.get(edit.partId)!.config;
    const after = clampConfig({ ...before, ...edit.patch });
    return (Object.keys(after) as (keyof PartConfig)[]).some((key) => after[key] !== before[key]);
  });
}

/** Silence would read as "all is well", so failing requests are always mentioned. */
function unexplained({ graph, metrics, nameOf }: Context): Finding {
  const busiest = [...graph.byId.values()].filter((part) => part.kind !== "client").sort((a, b) => (metrics.parts[b.id]?.load ?? 0) - (metrics.parts[a.id]?.load ?? 0))[0];
  return {
    id: "unexplained", severity: "critical", partId: busiest?.id ?? null,
    title: "Some requests are failing",
    evidence: `${count(metrics.users.failed + metrics.users.blocked)} of ${count(metrics.users.offered)} user requests fail each second.`,
    why: `No single part stands out.${busiest ? ` ${nameOf(busiest)} is the busiest, so look there first.` : ""} Right after a change this can also be the system catching up.`,
    fixes: [],
  };
}

function findingsFor(part: Part, m: PartMetrics | undefined, context: Context): Finding[] {
  if (!m) return [];
  const checks = [connection, outage, failover, oneAddress, serverLoad, functionLoad, cacheLoad, databaseLoad, backlog, streamLoad, droppedEvents, bots, strictRules, heavyMedia, retryStorm, singlePoint, idleServers];
  return checks.flatMap((check) => check(part, m, context) ?? []);
}

type Check = (part: Part, m: PartMetrics, context: Context) => Finding | null;

const connection: Check = (part, _m, { graph, nameOf }) => {
  const directs = ["client", "router", "shield", "cdn", "balancer", "gateway"].includes(part.kind);
  if (!directs || graph.outgoing.get(part.id)!.length > 0) return null;
  return {
    id: `connect-${part.id}`, severity: "critical", partId: part.id,
    title: `${nameOf(part)} leads nowhere`,
    evidence: "It has no outgoing connection.",
    why: "Requests arrive here, but there is nothing to pass them to, so they fail. Drag from its right-hand dot to another part.",
    fixes: [],
  };
};

const outage: Check = (part, m, { graph, nameOf }) => {
  if (m.up || m.load === 0) return null;
  // A database with a standby comes back by itself.
  const takingOver = m.readOnly;
  const spread: Fix | null = part.config.managed || takingOver ? null : {
    label: "Spread over 2 zones",
    tradeoff: "You pay for spare capacity that is idle on a normal day.",
    edits: [...balancerFor(part, graph), config(part.id, { ...runServers(part, Math.max(2, m.totalInstances)), zones: 2 })],
  };
  return {
    id: `down-${part.id}`, severity: "critical", partId: part.id,
    title: `${nameOf(part)} is down`,
    evidence: takingOver ? "Its primary failed, and the standby needs about 20 seconds to take over." : "It is receiving requests but has no healthy copy left.",
    why: takingOver ? "A standby answers nothing until it is promoted. A read replica could keep answering reads during those seconds." : "Everything that depends on it now fails or waits for a time-out. A part with a second copy in another zone would have survived.",
    fixes: [
      { label: "Repair it", tradeoff: "Works now, but the next failure will hurt just as much.", edits: [], events: repairs(part) },
      ...(spread ? [spread] : []),
    ],
  };
};

const failover: Check = (part, m, { nameOf }) => {
  if (!m.up || !m.readOnly) return null;
  return {
    id: `failover-${part.id}`, severity: "critical", partId: part.id,
    title: `${nameOf(part)} cannot save anything right now`,
    evidence: "Its primary failed, and a replica needs about 20 seconds to take over.",
    why: "Only the primary accepts writes. Reads continue from the replicas, but every write fails until one of them is promoted.",
    fixes: [{ label: "Repair the primary", tradeoff: "In real life you wait for the promotion. Watch it happen first.", edits: [], events: repairs(part) }],
  };
};

const oneAddress: Check = (part, m, { graph, nameOf }) => {
  if (m.totalInstances < 2 || !lacksBalancer(part, graph)) return null;
  return {
    id: `balance-${part.id}`, severity: "critical", partId: part.id,
    title: `Only one of your ${m.totalInstances} servers is working`,
    evidence: `Requests reach ${nameOf(part)} at a single address.`,
    why: "Users know one address, so the other servers sit idle. A load balancer gives them one address and spreads the requests.",
    fixes: [{ label: "Add a load balancer", tradeoff: "One more hop, a millisecond or two.", edits: [{ type: "insertBefore", partId: part.id, service: "elb" }] }],
  };
};

const serverLoad: Check = (part, m, { graph, nameOf, metrics }) => {
  if (!isServer(part) || onlyReadsMessages(part, graph) || !m.up || m.load < BUSY || (lacksBalancer(part, graph) && m.totalInstances > 1)) return null;
  const { size } = part.config;
  const running = m.totalInstances;
  const wanted = Math.min(LIMITS.instances.max, Math.max(running + 1, Math.ceil((running * m.load) / COMFORTABLE)));
  const balancer = balancerFor(part, graph);
  const fixes: Fix[] = [
    {
      label: balancer.length > 0 ? `Run ${wanted} servers behind a load balancer` : `Run ${wanted} servers`,
      tradeoff: "Costs more, and servers must not keep user data in memory.",
      edits: [...balancer, config(part.id, runServers(part, wanted))],
    },
  ];
  if (!part.config.autoScale) {
    fixes.push({
      label: "Turn on auto scaling",
      tradeoff: `New servers take about ${part.config.bootSeconds} seconds, so sudden spikes still hurt.`,
      edits: [...balancer, config(part.id, { autoScale: true, minInstances: running, maxInstances: Math.max(part.config.maxInstances, wanted * 2) })],
    });
  }
  const callers = callersOf(part, graph);
  if (part.kind === "worker" && callers.every(isCompute) && m.arriving.read + m.arriving.media + m.arriving.bot === 0) {
    fixes.push({ label: "Put a queue in front", tradeoff: "Callers get 'accepted' instead of 'done', and the work finishes later.", edits: [{ type: "insertBefore", partId: part.id, service: "sqs" }] });
  }
  if (size < 8) {
    fixes.push({
      label: `Use a server ${size * 2 === 2 ? "twice" : `${size * 2} times`} the ${size === 1 ? "size" : "original size"}`,
      tradeoff: "Simple, but there is a biggest size, and it is still one thing that can fail.",
      edits: [config(part.id, { size: size * 2 })],
    });
  }
  return {
    id: `servers-${part.id}`, severity: m.load > 1 ? "critical" : "warning", partId: part.id,
    title: m.load > 1 ? `${nameOf(part)} is overloaded` : `${nameOf(part)} is nearly full`,
    evidence: `${percent(m.load)} of capacity. ${count(metrics.users.failed)} user requests fail each second across the system.`,
    why: "Each server can do a fixed amount of work per second. Close to the limit, requests queue inside it and get slow. Past the limit, they fail.",
    fixes,
  };
};

const functionLoad: Check = (part, m, { graph, nameOf }) => {
  if (part.kind !== "function" || onlyReadsMessages(part, graph) || !m.up || m.load < BUSY) return null;
  const { maxInstances } = part.config;
  const wanted = Math.min(LIMITS.maxInstances.max, Math.ceil((maxInstances * m.load) / COMFORTABLE));
  return {
    id: `functions-${part.id}`, severity: m.load > 1 ? "critical" : "warning", partId: part.id,
    title: m.load > 1 ? `${nameOf(part)} has reached its limit` : `${nameOf(part)} is close to its limit`,
    evidence: `${percent(m.load)} of what ${count(maxInstances)} copies can do at the same time.`,
    why: "Functions add copies by themselves, but only up to a limit on how many may run at once. Requests above that limit are refused.",
    fixes: wanted > maxInstances ? [{ label: `Allow ${count(wanted)} copies at once`, tradeoff: "You pay for every call, and the database behind it must cope with that many callers.", edits: [config(part.id, { maxInstances: wanted })] }] : [],
  };
};

const cacheLoad: Check = (part, m, { nameOf }) => {
  if (part.kind !== "cache" || !m.up || m.load < BUSY) return null;
  const wanted = Math.min(LIMITS.instances.max, Math.max(m.totalInstances + 1, Math.ceil((m.totalInstances * m.load) / COMFORTABLE)));
  return {
    id: `cache-${part.id}`, severity: m.load > 1 ? "critical" : "warning", partId: part.id,
    title: m.load > 1 ? `${nameOf(part)} is overloaded` : `${nameOf(part)} is nearly full`,
    evidence: `${percent(m.load)} of capacity over ${m.totalInstances} node${m.totalInstances === 1 ? "" : "s"}.`,
    why: "Memory is fast, but one node still answers a limited number of questions per second. What it cannot answer falls through to the database.",
    fixes: [{ label: `Use ${wanted} nodes`, tradeoff: "More memory to pay for.", edits: [config(part.id, runServers(part, wanted))] }],
  };
};

const databaseLoad: Check = (part, m, { graph, nameOf }) => {
  if (part.kind !== "database" || !m.up || m.load < BUSY) return null;
  const { replicas, shards, hotKey } = part.config;
  const reads = m.arriving.read + m.arriving.bot;
  const writeWork = m.arriving.write * 3;
  const mostlyReads = reads > writeWork;
  const servers = callersOf(part, graph).filter(isCompute);
  const uncached = servers.filter((server) => !graph.outgoing.get(server.id)!.some((link) => graph.byId.get(link.target)!.kind === "cache"));
  const fixes: Fix[] = [];

  if (mostlyReads && uncached.length > 0) {
    fixes.push({ label: "Add a cache", tradeoff: "Answers can be slightly old, and you must plan for the cache failing.", edits: [{ type: "attach", callers: uncached.map((server) => server.id), service: "elasticache" }] });
  }
  if (mostlyReads && replicas < 15) {
    const more = Math.min(15, Math.max(replicas + 1, Math.ceil(((1 + replicas) * m.load) / COMFORTABLE) - 1));
    fixes.push({ label: `Use ${more} read replica${more > 1 ? "s" : ""}`, tradeoff: "Replicas run a moment behind, so a user may not see their own change at once.", edits: [config(part.id, { replicas: more })] });
  }
  if (!mostlyReads) {
    const producers = servers.filter((server) => !graph.outgoing.get(server.id)!.some((link) => isAsync(graph.byId.get(link.target)!.kind)));
    if (hotKey > 0.2) fixes.push({ label: "Pick a better shard key", tradeoff: "Existing data must be moved to its new home.", edits: [config(part.id, { hotKey: 0 })] });
    const wanted = Math.max(shards + 1, Math.ceil((shards * m.load) / COMFORTABLE));
    fixes.push({ label: `Split into ${wanted} shards`, tradeoff: "Queries across shards become hard. Only do this when simpler fixes run out.", edits: [config(part.id, { shards: wanted })] });
    if (producers.length === servers.length && servers.length === 1 && servers[0].kind === "service") {
      fixes.push({ label: "Put writes in a queue", tradeoff: "Users get 'accepted' instead of 'done', and workers save it shortly after.", edits: queueWrites(servers[0], part) });
    }
  }
  if (part.config.size < 8) fixes.push({ label: "Use a bigger database server", tradeoff: "Quick relief, but there is a largest size.", edits: [config(part.id, { size: part.config.size * 2 })] });

  return {
    id: `database-${part.id}`, severity: m.load > 1 ? "critical" : "warning", partId: part.id,
    title: m.load > 1 ? `${nameOf(part)} is overloaded` : `${nameOf(part)} is nearly full`,
    evidence: `${percent(m.load)} of capacity: ${count(reads)} reads and ${count(m.arriving.write)} writes per second.`,
    why: mostlyReads
      ? "Most of this work is reading, often the same data again and again. Remember popular answers in a cache, or let copies share the reading."
      : hotKey > 0.2 && shards > 1
        ? "The writes are not spread evenly. One popular key sends most of them to a single shard while the others are idle."
        : "Most of this work is writing. Only the primary can write, so replicas and caches will not help. Split the data, or smooth out the bursts.",
    fixes,
  };
};

/** The queue's workers write to the database at their own steady pace. */
function queueWrites(server: Part, database: Part): Edit[] {
  return [{ type: "attach", callers: [server.id], service: "sqs" }, { type: "attach", callers: ["$last"], service: "workers", patch: { instances: 4 } }, { type: "attach", callers: ["$last"], service: `#${database.id}` }];
}

const backlog: Check = (part, m, { graph, nameOf, metrics }) => {
  if (!["queue", "stream"].includes(part.kind)) return null;
  const consumers = graph.outgoing.get(part.id)!.map((link) => graph.byId.get(link.target)!);
  if (consumers.length === 0) {
    return m.handled === 0 ? null : {
      id: `unread-${part.id}`, severity: "warning", partId: part.id,
      title: `Nobody reads from ${nameOf(part)}`,
      evidence: `${count(m.backlog)} messages are waiting.`,
      why: "Messages are stored safely, but the work never gets done. Connect workers or a function to it.",
      fixes: [{ label: "Add workers", tradeoff: "More servers to pay for.", edits: [{ type: "attach", callers: [part.id], service: "workers", patch: { instances: 2 } }] }],
    };
  }
  if (m.backlog < NOTICEABLE_BACKLOG) return null;
  const slowest = consumers.reduce((a, b) => ((metrics.parts[a.id]?.handled ?? 0) <= (metrics.parts[b.id]?.handled ?? 0) ? a : b));
  const arrivingRate = m.handled;
  const isFunction = slowest.kind === "function";
  // Consumers may read from several queues, and must keep up with all of them.
  const workRate = callersOf(slowest, graph).reduce((sum, caller) => sum + (metrics.parts[caller.id]?.handled ?? 0), 0);
  const perCopy = slowest.config.capacity * slowest.config.size;
  const running = isFunction ? slowest.config.maxInstances : (metrics.parts[slowest.id]?.totalInstances ?? slowest.config.instances);
  const mostCopies = isFunction ? LIMITS.maxInstances.max : LIMITS.instances.max;
  const wanted = Math.min(mostCopies, Math.max(running + 1, Math.ceil(workRate / perCopy / COMFORTABLE)));
  const consumer = metrics.parts[slowest.id];
  if (consumer?.up === false) {
    return {
      id: `backlog-${part.id}`, severity: "warning", partId: part.id,
      title: `Work is piling up in ${nameOf(part)}`,
      evidence: `${count(m.backlog)} messages waiting, with ${count(arrivingRate)} more each second.`,
      why: `${nameOf(slowest)} is down, so it picks up no work. The messages are safe and will be handled once it is back.`,
      fixes: [{ label: `Repair ${nameOf(slowest)}`, tradeoff: "The line takes a while to empty afterwards.", edits: [], events: repairs(slowest) }],
    };
  }
  // Some work still getting through means more consumers do help.
  const broken = (consumer?.success ?? 1) > 0.1 ? undefined : graph.outgoing.get(slowest.id)!.map((link) => graph.byId.get(link.target)!).find((target) => metrics.parts[target.id]?.up === false);
  const limited = part.kind === "stream" && isServer(slowest) && running >= part.config.partitions;
  const moreWorkers: Edit = config(slowest.id, isFunction ? { maxInstances: wanted } : runServers(slowest, wanted));
  const edits = part.kind === "stream" && !isFunction && wanted > part.config.partitions ? [config(part.id, { partitions: wanted }), moreWorkers] : [moreWorkers];
  return {
    id: `backlog-${part.id}`, severity: "warning", partId: part.id,
    title: `Work is piling up in ${nameOf(part)}`,
    evidence: `${count(m.backlog)} messages waiting, with ${count(arrivingRate)} more each second.`,
    why: broken ? `${nameOf(slowest)} cannot finish anything while ${nameOf(broken)} is down, so messages go back in line. Nothing is lost, and more consumers would not help.` : limited
      ? `Each partition feeds one consumer at a time. With ${part.config.partitions} partitions, only ${part.config.partitions} consumers can work, however many you run.`
      : `${nameOf(slowest)} finishes work more slowly than it arrives. Users are fine for now, but results get later and later.`,
    fixes: isCompute(slowest) && !broken ? [{ label: edits.length > 1 ? `Use ${times(wanted)} partitions and ${times(wanted)} consumers` : `Run ${times(wanted)} consumers`, tradeoff: edits.length > 1 ? "Changing partitions can change which partition a key lands in, so order may shift." : "More servers to pay for, and more load on whatever they call.", edits }] : [],
  };
};

const streamLoad: Check = (part, m, { nameOf }) => {
  if (part.kind !== "stream" || !m.up || m.load < BUSY) return null;
  const wanted = Math.ceil((part.config.partitions * m.load) / COMFORTABLE);
  return {
    id: `partitions-${part.id}`, severity: m.load > 1 ? "critical" : "warning", partId: part.id,
    title: `${nameOf(part)} cannot accept events fast enough`,
    evidence: `${percent(m.load)} of capacity over ${part.config.partitions} partitions.`,
    why: "Each partition accepts a limited number of events per second. More partitions share the writing.",
    fixes: [{ label: `Use ${wanted} partitions`, tradeoff: "Order is only kept inside one partition.", edits: [config(part.id, { partitions: wanted })] }],
  };
};

const droppedEvents: Check = (part, _m, { graph, nameOf, metrics }) => {
  if (part.kind !== "topic") return null;
  const struggling = graph.outgoing.get(part.id)!.map((link) => graph.byId.get(link.target)!).find((target) => (metrics.parts[target.id]?.success ?? 1) < 0.99);
  if (!struggling) return null;
  return {
    id: `dropped-${part.id}`, severity: "warning", partId: struggling.id,
    title: `${nameOf(struggling)} is losing events`,
    evidence: `${percent(1 - metrics.parts[struggling.id].success)} of the events sent by ${nameOf(part)} fail here.`,
    why: "A topic pushes events immediately and does not wait for slow listeners. A queue in between holds them until the listener is ready.",
    fixes: [{ label: "Put a queue in between", tradeoff: "Events are handled a little later.", edits: [{ type: "insertBefore", partId: struggling.id, service: "sqs" }] }],
  };
};

const bots: Check = (part, _m, { graph, metrics }) => {
  if (part.kind !== "client") return null;
  const { offered, blocked } = metrics.bots;
  const share = offered / Math.max(1, offered + metrics.users.offered);
  if (share < 0.15 || blocked / offered > 0.6) return null;
  const filter = [...graph.byId.values()].find((other) => other.kind === "shield" || (other.kind === "gateway" && other.config.strictness > 0));
  return {
    id: `bots-${part.id}`, severity: metrics.successRate < 0.99 ? "critical" : "warning", partId: filter?.id ?? part.id,
    title: "Bots are using up your system",
    evidence: `${percent(share)} of requests come from bots, and only ${percent(offered > 0 ? blocked / offered : 0)} of those are blocked.`,
    why: "Bots cost as much to answer as people do, and they often ask for things that are not cached. Stop them at the edge, before they reach your servers.",
    fixes: filter
      ? [{ label: "Make the bot rules stricter", tradeoff: "Too strict, and real people get blocked as well.", edits: [config(filter.id, { strictness: Math.min(0.7, Math.max(0.6, filter.config.strictness + 0.2)) })] }]
      : [{ label: "Add a web firewall (WAF)", tradeoff: "A small cost per request, and rules need tuning.", edits: [{ type: "insertAfter", partId: part.id, service: "waf" }] }],
  };
};

const strictRules: Check = (part, m, { nameOf }) => {
  const passingUsers = m.arriving.read + m.arriving.write + m.arriving.media;
  if (part.kind === "client" || passingUsers === 0 || m.blockedUsers / passingUsers < 0.01) return null;
  const limited = part.config.rateLimit > 0;
  return {
    id: `strict-${part.id}`, severity: "warning", partId: part.id,
    title: `${nameOf(part)} is blocking real people`,
    evidence: `${count(m.blockedUsers)} genuine requests are refused each second.`,
    why: limited ? "The request limit is lower than your real traffic." : "Very strict rules catch people who merely look unusual, such as an office sharing one address.",
    fixes: [limited
      ? { label: "Raise the request limit", tradeoff: "The parts behind it must cope with more traffic.", edits: [config(part.id, { rateLimit: Math.ceil((passingUsers + m.arriving.bot * 0.3) * 1.3) })] }
      : { label: "Relax the rules a little", tradeoff: "A few more bots get through.", edits: [config(part.id, { strictness: 0.7 })] }],
  };
};

const heavyMedia: Check = (part, m, { graph, nameOf }) => {
  if (!isServer(part) || m.arriving.media === 0 || m.arriving.media * 4 < m.arriving.read + m.arriving.write || m.load < 0.5) return null;
  const hasCdn = [...graph.byId.values()].some((other) => other.kind === "cdn");
  const users = [...graph.byId.values()].find((other) => other.kind === "client");
  if (hasCdn || !users) return null;
  return {
    id: `media-${part.id}`, severity: "warning", partId: part.id,
    title: `${nameOf(part)} is busy sending files`,
    evidence: `${count(m.arriving.media)} images or videos per second, each about four times the work of a normal request.`,
    why: "These files are the same for everyone, so your servers repeat the same heavy work. A CDN keeps copies near users and answers for you.",
    fixes: [{ label: "Add a CDN", tradeoff: "When a file changes, old copies must expire or be cleared.", edits: [{ type: "insertAfter", partId: users.id, service: "cloudfront" }] }],
  };
};

const retryStorm: Check = (part, m, { graph, nameOf }) => {
  if (m.load <= 1) return null;
  const caller = callersOf(part, graph).find((other) => other.config.retries > 0 && !other.config.breaker && other.kind !== "client");
  if (!caller) return null;
  return {
    id: `retry-${part.id}`, severity: "critical", partId: caller.id,
    title: "Retries are making things worse",
    evidence: `${nameOf(caller)} tries each failed call up to ${caller.config.retries} more times while ${nameOf(part)} is at ${percent(m.load)}.`,
    why: "Each failure creates more calls, which cause more failures. The system can stay down even after the original spike has passed.",
    fixes: [
      { label: "Add a circuit breaker", tradeoff: "Some calls fail at once, so have a simple fallback to show.", edits: [config(caller.id, { breaker: true })] },
      { label: "Stop retrying", tradeoff: "Brief network blips will now reach the user.", edits: [config(caller.id, { retries: 0 })] },
    ],
  };
};

const singlePoint: Check = (part, m, { graph, nameOf }) => {
  const { managed, zones, replicas } = part.config;
  const copies = m.totalInstances;
  if (managed || !m.up || m.load >= BUSY) return null;
  const exposed = part.kind === "database" ? replicas === 0 && zones === 1 : (isServer(part) || part.kind === "cache") && (copies === 1 || zones === 1);
  if (!exposed) return null;
  return {
    id: `single-${part.id}`, severity: "tip", partId: part.id,
    title: `${nameOf(part)} has no backup`,
    evidence: part.kind === "database" || copies === 1 ? "There is only one copy." : "Every copy is in the same zone.",
    why: "Servers and whole data centres do fail. A copy in a second zone keeps you running when one goes dark.",
    fixes: [{ label: "Spread over 2 zones", tradeoff: "You pay for the second copy.", edits: part.kind === "database" ? [config(part.id, { zones: 2 })] : [...balancerFor(part, graph), config(part.id, { ...runServers(part, Math.max(2, copies)), zones: 2 })] }],
  };
};

const idleServers: Check = (part, m, { nameOf }) => {
  if (part.kind !== "service" || part.config.autoScale || part.config.instances < 4 || m.load > 0.15 || !m.up) return null;
  const wanted = Math.max(2, Math.ceil((part.config.instances * m.load) / COMFORTABLE));
  return {
    id: `idle-${part.id}`, severity: "tip", partId: part.id,
    title: `${nameOf(part)} is mostly idle`,
    evidence: `${part.config.instances} servers at ${percent(m.load)} load.`,
    why: "Good design is also about cost. You are paying for servers that wait.",
    fixes: [{ label: `Run ${wanted} servers`, tradeoff: "Less room for a sudden spike.", edits: [config(part.id, { instances: wanted })] }],
  };
};
