import type { PartConfig, PartKind } from "./types";

const BASE: PartConfig = {
  instances: 1,
  size: 1,
  /** Managed front doors and storage have no limit worth teaching, so nothing reaches it. */
  capacity: 1_000_000_000,
  latency: 2,
  hitRate: 0,
  apiHitRate: 0,
  replicas: 0,
  shards: 1,
  hotKey: 0,
  partitions: 1,
  strictness: 0,
  blockPower: 0,
  rateLimit: 0,
  autoScale: false,
  minInstances: 1,
  maxInstances: 20,
  bootSeconds: 60,
  zones: 1,
  region: 1,
  managed: false,
  retries: 0,
  breaker: false,
  writeBoth: false,
  trafficShare: 1,
  writeShare: 0.1,
  mediaShare: 0.3,
  hourlyCost: 0,
  requestCost: 0,
};

/** Rounded teaching values: realistic relative to each other, not provider quotas or prices. */
const BY_KIND: Record<PartKind, Partial<PartConfig>> = {
  client: { latency: 20, managed: true },
  router: { latency: 5, managed: true, requestCost: 0.01 },
  shield: { strictness: 0.6, blockPower: 0.95, managed: true, hourlyCost: 0.05, requestCost: 0.02 },
  cdn: { latency: 10, hitRate: 0.95, managed: true, requestCost: 0.03 },
  balancer: { managed: true, hourlyCost: 0.03, requestCost: 0.01 },
  gateway: { latency: 5, blockPower: 0.6, managed: true, requestCost: 0.05 },
  service: { capacity: 500, latency: 30, hourlyCost: 0.1 },
  function: { capacity: 20, latency: 40, maxInstances: 1000, managed: true, requestCost: 0.2 },
  worker: { capacity: 100, latency: 200, hourlyCost: 0.1 },
  cache: { capacity: 50_000, latency: 1, hitRate: 0.85, hourlyCost: 0.15 },
  database: { capacity: 2000, latency: 8, hourlyCost: 0.4 },
  storage: { latency: 40, managed: true, requestCost: 0.03 },
  queue: { latency: 6, managed: true, requestCost: 0.03 },
  topic: { latency: 6, managed: true, requestCost: 0.03 },
  stream: { capacity: 5000, latency: 5, partitions: 4, zones: 3, managed: true, hourlyCost: 0.05 },
};

export function defaultConfig(kind: PartKind): PartConfig {
  return { ...BASE, ...BY_KIND[kind] };
}

/** The most a design may hold. The board, edits and saved files share these, so anything you can build can be opened again. */
export const MAX_PARTS = 150;
export const MAX_LINKS = 500;
export const MAX_RPS = 1e9;

type NumericField = { [K in keyof PartConfig]: PartConfig[K] extends number ? K : never }[keyof PartConfig];

/** Allowed ranges. The side panel, edits and imported files all use these. */
export const LIMITS: Record<NumericField, { min: number; max: number; integer?: true }> = {
  instances: { min: 1, max: 10_000, integer: true },
  size: { min: 1, max: 8, integer: true },
  capacity: { min: 1, max: 1e9 },
  latency: { min: 0, max: 60_000 },
  hitRate: { min: 0, max: 0.99 },
  apiHitRate: { min: 0, max: 0.99 },
  replicas: { min: 0, max: 15, integer: true },
  shards: { min: 1, max: 1000, integer: true },
  hotKey: { min: 0, max: 0.95 },
  partitions: { min: 1, max: 5000, integer: true },
  strictness: { min: 0, max: 1 },
  blockPower: { min: 0, max: 1 },
  rateLimit: { min: 0, max: 1e9 },
  minInstances: { min: 1, max: 10_000, integer: true },
  maxInstances: { min: 1, max: 100_000, integer: true },
  bootSeconds: { min: 0, max: 600 },
  zones: { min: 1, max: 3, integer: true },
  region: { min: 1, max: 2, integer: true },
  retries: { min: 0, max: 5, integer: true },
  trafficShare: { min: 0, max: 100 },
  writeShare: { min: 0, max: 1 },
  mediaShare: { min: 0, max: 1 },
  hourlyCost: { min: 0, max: 1000 },
  requestCost: { min: 0, max: 1000 },
};

export function clampConfig(config: PartConfig): PartConfig {
  const next = { ...config };
  for (const key of Object.keys(LIMITS) as NumericField[]) {
    const { min, max, integer } = LIMITS[key];
    const value = Math.min(max, Math.max(min, next[key]));
    next[key] = integer ? Math.round(value) : value;
  }
  next.maxInstances = Math.max(next.minInstances, next.maxInstances);
  next.mediaShare = Math.min(next.mediaShare, 1 - next.writeShare);
  return next;
}
