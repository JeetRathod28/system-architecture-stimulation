import { arrange, build } from "@/design/build";
import { applyEdits } from "@/design/edits";
import type { Edit } from "@/engine/diagnose";
import type { Design, Part, PartMetrics, SimEvent, Traffic } from "@/engine/types";
import { formatCount, formatDuration, formatRate } from "@/lib/format";
import { createSimulator, type ScheduledEvent, type SimulatorStore } from "@/store/simulator";

export const CASES_PER_GAME = 5;
const INSPECT_COST = 10;
const MISTAKE_COST = 25;
const FULL_SCORE = 100;
const LEAST_SCORE = 10;
/** Long enough for every breakdown to show itself before the player arrives. */
const WARM_UP_SECONDS = 40;

export interface Cure {
  label: string;
  edits: Edit[];
  events?: SimEvent[];
}

/** Names in braces follow the chosen set. */
export interface Case {
  id: string;
  title: string;
  report: string;
  design: Design;
  traffic: Traffic;
  schedule?: ScheduledEvent[];
  culprit: string;
  cure: Cure;
  /** Sound sensible, and do not work. */
  decoys: Cure[];
  because: string;
  lesson: string;
}

const reads = { writeShare: 0, mediaShare: 0 };
const mixed = { writeShare: 0.1, mediaShare: 0 };
const writes = { writeShare: 1, mediaShare: 0 };
const set = (partId: string, patch: Extract<Edit, { type: "config" }>["patch"]): Edit => ({ type: "config", partId, patch });

export const CASES: Case[] = [
  {
    id: "tired-database", title: "The slow morning", report: "“Every page hangs. We already doubled the servers and nothing changed!”",
    design: build({ users: ["users", reads], lb: "elb", app: ["ec2", { instances: 20 }], db: "rds" }, "users > lb > app > db"), traffic: { usersRps: 6000, botRps: 0 },
    culprit: "db", cure: { label: "Remember popular answers in a cache", edits: [{ type: "attach", callers: ["app"], service: "elasticache" }] },
    decoys: [{ label: "Double the servers again", edits: [set("app", { instances: 40 })] }, { label: "Add a firewall", edits: [{ type: "insertAfter", partId: "users", service: "waf" }] }],
    because: "The servers had plenty of room. All of them were waiting for one database that answers about 2,000 reads a second, and it was asked 6,000.", lesson: "caching",
  },
  {
    id: "lonely-server", title: "Four servers, one worker", report: "“We pay for four servers, and customers still get errors. Did we buy broken ones?”",
    design: build({ users: ["users", mixed], app: ["ec2", { instances: 4 }], db: ["rds", { size: 2 }] }, "users > app > db"), traffic: { usersRps: 1500, botRps: 0 },
    culprit: "app", cure: { label: "Put a load balancer in front", edits: [{ type: "insertBefore", partId: "app", service: "elb" }] },
    decoys: [{ label: "Buy four more servers", edits: [set("app", { instances: 8 })] }, { label: "Add database replicas", edits: [set("db", { replicas: 3 })] }],
    because: "Visitors know one address, so one server did all the work while three sat idle. A load balancer gives them one address and shares the requests.", lesson: "load-balancing",
  },
  {
    id: "endless-echo", title: "The spike that never ended", report: "“The rush was over long ago. Visitor numbers are normal. Why is everything still down?”",
    design: build({ users: ["users", reads], lb: "elb", app: ["ec2", { instances: 20, retries: 3 }], db: "rds" }, "users > lb > app > db"), traffic: { usersRps: 1700, botRps: 0 }, schedule: [{ at: 2, event: { type: "spike", multiplier: 3, seconds: 10 } }],
    culprit: "app", cure: { label: "Install a circuit breaker", edits: [set("app", { breaker: true })] },
    decoys: [{ label: "Retry more often", edits: [set("app", { retries: 5 })] }, { label: "Add more servers", edits: [set("app", { instances: 40 })] }],
    because: "The database looks guilty, but it is a victim. Each failed call was tried three more times, so the servers kept it drowned. A breaker stops the calls for a moment and lets it recover.", lesson: "retry-storm",
  },
  {
    id: "narrow-road", title: "Ten workers, nothing done", report: "“Events are hours behind. We hired ten consumers, and eight of them say they have nothing to do.”",
    design: build({ users: ["users", writes], lb: "elb", app: ["ec2", { instances: 4 }], log: ["msk", { partitions: 2 }], readers: ["workers", { instances: 10 }] }, "users > lb > app > log > readers"), traffic: { usersRps: 400, botRps: 0 },
    culprit: "log", cure: { label: "Open more partitions", edits: [set("log", { partitions: 20 })] },
    decoys: [{ label: "Hire ten more consumers", edits: [set("readers", { instances: 20 })] }, { label: "Use more web servers", edits: [set("app", { instances: 12 })] }],
    because: "Each partition feeds one consumer at a time. With two partitions, only two of the ten could ever work.", lesson: "kafka",
  },
  {
    id: "one-hot-shard", title: "Eleven sleeping shards", report: "“We split the database into twelve pieces. Saving a score still fails most of the time.”",
    design: build({ users: ["users", writes], lb: "elb", app: ["ec2", { instances: 14 }], db: ["rds", { shards: 12, hotKey: 0.7 }] }, "users > lb > app > db"), traffic: { usersRps: 4000, botRps: 0 },
    culprit: "db", cure: { label: "Choose a shard key that spreads evenly", edits: [set("db", { hotKey: 0 })] },
    decoys: [{ label: "Split into twenty shards", edits: [set("db", { shards: 20 })] }, { label: "Add read replicas", edits: [set("db", { replicas: 4 })] }],
    because: "The key was the country, and most players live in one. One shard took over 70% of the writes. More shards cannot fix a bad key.", lesson: "sharding",
  },
  {
    id: "open-door", title: "Popular, but not loved", report: "“Record traffic today! But sales are down, and the site keeps failing.”",
    design: build({ users: ["users", mixed], waf: ["waf", { strictness: 0.05 }], lb: "elb", app: ["ec2", { instances: 3 }], db: ["rds", { size: 2 }] }, "users > waf > lb > app > db"), traffic: { usersRps: 400, botRps: 4000 },
    culprit: "waf", cure: { label: "Make the bot rules stricter", edits: [set("waf", { strictness: 0.7 })] },
    decoys: [{ label: "Add three servers", edits: [set("app", { instances: 6 })] }, { label: "Add database replicas", edits: [set("db", { replicas: 3 })] }],
    because: "Most of the visitors were bots, and the firewall rules were so loose that most of them got in.", lesson: "bots",
  },
  {
    id: "lost-memory", title: "It forgot everything", report: "“Nobody deployed anything. At noon the database went from sleepy to screaming.”",
    design: build({ users: ["users", reads], lb: "elb", app: ["ec2", { instances: 20 }], cache: "elasticache", db: "rds" }, "users > lb > app > cache; app > db"), traffic: { usersRps: 7000, botRps: 0 }, schedule: [{ at: 5, event: { type: "failKind", kind: "cache" } }],
    culprit: "cache", cure: { label: "Repair it, and run a second node", edits: [set("cache", { instances: 2, zones: 2 })], events: [{ type: "repair", partId: "cache" }] },
    decoys: [{ label: "Add more servers", edits: [set("app", { instances: 40 })] }, { label: "Add one read replica", edits: [set("db", { replicas: 1 })] }],
    because: "The only cache node died. The 85% of reads it used to answer all fell on the database at once.", lesson: "caching",
  },
  {
    id: "strict-bouncer", title: "Everything is green", report: "“All our dashboards look healthy. So why does every tenth customer call us, unable to get in?”",
    design: build({ users: ["users", mixed], waf: ["waf", { rateLimit: 900 }], lb: "elb", app: ["ec2", { instances: 5 }], db: ["rds", { size: 2 }] }, "users > waf > lb > app > db"), traffic: { usersRps: 1000, botRps: 0 },
    culprit: "waf", cure: { label: "Raise the request limit", edits: [set("waf", { rateLimit: 3000 })] },
    decoys: [{ label: "Add three servers", edits: [set("app", { instances: 8 })] }, { label: "Add a cache", edits: [{ type: "attach", callers: ["app"], service: "elasticache" }] }],
    because: "Nothing was overloaded. The firewall let only 900 requests a second through, and you have 1,000 real customers.", lesson: "bots",
  },
];

/** A running copy of the broken system. */
export function openCase(item: Case): SimulatorStore {
  const store = createSimulator({ design: item.design, traffic: item.traffic, schedule: item.schedule });
  store.getState().advance(WARM_UP_SECONDS);
  return store;
}

export function applyCure(store: SimulatorStore, cure: Cure): void {
  store.getState().edit((design) => {
    const next = applyEdits(design, cure.edits);
    return next.links === design.links ? next : arrange(next);
  });
  cure.events?.forEach((event) => store.getState().send(event));
}

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export const caseScore = (inspected: number, mistakes: number) => Math.max(LEAST_SCORE, FULL_SCORE - INSPECT_COST * Math.max(0, inspected - 1) - MISTAKE_COST * mistakes);

export function caseStars(total: number, cases = CASES_PER_GAME): number {
  const share = total / (cases * FULL_SCORE);
  return share >= 0.75 ? 3 : share >= 0.55 ? 2 : share >= 0.3 ? 1 : 0;
}

/** What an inspection reveals: plain facts, never a verdict. */
export function evidenceFor(part: Part, m: PartMetrics, design: Design): string[] {
  const { kind, config } = part;
  const facts: string[] = [];
  const copies = (n: number, word: string) => `${formatCount(n)} ${word}${n === 1 ? "" : "s"}`;
  const isServer = kind === "service" || kind === "worker";
  const feeds = design.links.filter((link) => link.target === part.id).map((link) => design.parts.find((other) => other.id === link.source)!);
  const partitions = feeds.length > 0 && feeds.every((feed) => feed.kind === "stream") ? feeds.reduce((sum, feed) => sum + feed.config.partitions, 0) : Infinity;
  // A consumer without a partition of its own has nothing to read.
  const idle = Math.max(m.idleInstances, m.healthyInstances - partitions, 0);
  if (!m.up) facts.push("Not answering");
  if (kind === "client") return [`${formatRate(m.arriving.read + m.arriving.write + m.arriving.media)} from people`, `${formatRate(m.arriving.bot)} from bots`];
  if (isServer) facts.push(`${copies(m.totalInstances, "server")}, ${formatCount(m.healthyInstances)} healthy, ${formatCount(idle)} with nothing to do`);
  if (["service", "worker", "database", "function"].includes(kind) && m.up) facts.push(`${Math.round(m.load * 100)}% of its capacity in use`);
  if (kind === "database" && config.shards > 1) facts.push(`${copies(config.shards, "shard")}, the busiest gets ${Math.round((config.hotKey + (1 - config.hotKey) / config.shards) * 100)}% of the writes`);
  if (kind === "cache") facts.push(`${copies(m.totalInstances, "node")}, ${Math.round(m.hitRate * 100)}% of answers found`);
  if (kind === "stream") facts.push(copies(config.partitions, "partition"), `${formatCount(m.backlog)} events waiting`);
  if (kind === "shield") facts.push(`${formatRate(m.blockedBots)} bots turned away`, `${formatRate(m.arriving.bot - m.blockedBots)} bots let in`, `${formatRate(m.blockedUsers)} people turned away`);
  if (isServer && config.retries > 0) facts.push(`Tries every failed call ${config.retries} more times`);
  facts.push(`${formatRate(m.handled)} handled`);
  if (m.up) facts.push(`Answers in ${formatDuration(m.latency)}`);
  return facts;
}
