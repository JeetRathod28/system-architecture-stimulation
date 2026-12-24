export const TRAFFIC_CLASSES = ["read", "write", "media", "bot"] as const;
export type TrafficClass = (typeof TRAFFIC_CLASSES)[number];
/** Requests per second, split by class. */
export type Flow = Record<TrafficClass, number>;

export const PART_KINDS = [
  "client",
  "router",
  "shield",
  "cdn",
  "balancer",
  "gateway",
  "service",
  "function",
  "worker",
  "cache",
  "database",
  "storage",
  "queue",
  "topic",
  "stream",
] as const;
export type PartKind = (typeof PART_KINDS)[number];

/** Everything a learner can change about a part. Which fields matter depends on the kind. */
export interface PartConfig {
  /** Running copies. */
  instances: number;
  /** Multiplies the capacity and cost of each copy ("bigger server"). */
  size: number;
  /** Work units per second one size-1 copy can handle. */
  capacity: number;
  /** Response time in ms when idle. */
  latency: number;
  /** Cache or CDN: share of cacheable requests answered here. */
  hitRate: number;
  /** CDN only: share of API reads that can be cached at the edge. */
  apiHitRate: number;
  replicas: number;
  shards: number;
  /** Share of traffic aimed at one key, such as one celebrity's profile. */
  hotKey: number;
  /** Stream only: upper limit on consumers working in parallel. */
  partitions: number;
  /** How aggressively bots are filtered. 0 is off. */
  strictness: number;
  /** Best-case share of bots this part can recognise. */
  blockPower: number;
  /** Total requests per second let through. 0 is unlimited. */
  rateLimit: number;
  autoScale: boolean;
  minInstances: number;
  maxInstances: number;
  bootSeconds: number;
  /** Availability zones the copies are spread over. */
  zones: number;
  region: number;
  /** The provider keeps it alive across zones for you. */
  managed: boolean;
  /** Extra attempts after a failed call. */
  retries: number;
  breaker: boolean;
  /** Service only: write to the database as well as the queue. */
  writeBoth: boolean;
  /** Client only: this source's share of all users. */
  trafficShare: number;
  writeShare: number;
  mediaShare: number;
  /** Illustrative dollars per hour for one size-1 copy. */
  hourlyCost: number;
  /** Illustrative dollars per million requests. */
  requestCost: number;
}

export interface Part {
  id: string;
  kind: PartKind;
  /** Catalogue entry. Only affects name, logo and text, never behaviour. */
  service: string;
  x: number;
  y: number;
  config: PartConfig;
}

export const LINK_CARRIES = ["all", "read", "write", "media"] as const;
export type LinkCarries = (typeof LINK_CARRIES)[number];

export interface Link {
  id: string;
  source: string;
  target: string;
  /** Routers: share of the split. Services calling services: calls per request. */
  weight: number;
  carries: LinkCarries;
}

export interface Design {
  parts: Part[];
  links: Link[];
}

export interface Traffic {
  usersRps: number;
  botRps: number;
  /** When set, replaces every client's own share of files. */
  mediaShare?: number;
}

export type SimEvent =
  | { type: "traffic"; usersRps: number }
  | { type: "bots"; botRps: number }
  /** People change what they ask for, such as leaving a video for the home page. */
  | { type: "mix"; mediaShare: number }
  | { type: "spike"; multiplier: number; seconds: number }
  | { type: "zone"; down: boolean }
  | { type: "region"; down: boolean }
  | { type: "fail"; partId: string; count: number }
  | { type: "repair"; partId: string }
  /** One copy fails in the first part of this kind, whatever the learner has named or replaced. */
  | { type: "failKind"; kind: PartKind };

/** What a part remembers between ticks. */
export interface PartState {
  instances: number;
  failed: number;
  pending: { readyAt: number; count: number }[];
  /** Servers ordered by auto scaling to take the place of crashed ones. */
  replacements: { readyAt: number; count: number }[];
  lastScaleAt: number;
  /** Seconds since the part lost all capacity. 0 when it is up. */
  downFor: number;
  /** Share of a cache that is filled. A restarted cache is cold. */
  warmth: number;
  /** Waiting messages per outgoing link. Queues share one entry. */
  backlog: Record<string, number>;
  /** Messages per second handed over last tick, per outgoing link. */
  drained: Record<string, number>;
  /** Success rate last tick, used by retries and breakers upstream. */
  success: number;
  acceptance: number;
  /** Calls to this part are cut off until this time. */
  breakerUntil: number;
  activeFunctions: number;
}

export interface SimState {
  time: number;
  traffic: Traffic;
  spike: { multiplier: number; until: number } | null;
  zoneDown: boolean;
  regionDown: boolean;
  parts: Record<string, PartState>;
}

export interface PartMetrics {
  arriving: Flow;
  handled: number;
  /** Work ÷ capacity. Above 1 means requests are being dropped. */
  load: number;
  up: boolean;
  healthyInstances: number;
  totalInstances: number;
  startingInstances: number;
  /** Running, but nothing sends them traffic because there is no load balancer. */
  idleInstances: number;
  /** Databases: the copy that accepts writes has failed. */
  primaryLost: boolean;
  /** Databases: no replica has taken over yet, so nothing can be written. */
  readOnly: boolean;
  failedRps: number;
  blockedBots: number;
  blockedUsers: number;
  backlog: number;
  latency: number;
  hitRate: number;
  success: number;
  breakerOpen: boolean;
}

export interface Metrics {
  time: number;
  offered: Flow;
  /** Real users only, all per second. served + failed + blocked = offered users. */
  users: { offered: number; served: number; failed: number; blocked: number };
  bots: { offered: number; blocked: number };
  successRate: number;
  latency: number;
  p95: number;
  backlog: number;
  hourlyCost: number;
  bottleneck: string | null;
  parts: Record<string, PartMetrics>;
  links: Record<string, Flow>;
}
