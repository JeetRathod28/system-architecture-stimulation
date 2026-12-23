/** Pure rules behind the concept demos, kept apart from the screens so they can be tested. */

export type Balancing = "round-robin" | "least-busy" | "ip-hash";

/** Requests have different sizes; each server finishes one unit of work per turn. */
export function chooseServer(method: Balancing, queues: number[], turn: number, visitor: number): number {
  switch (method) {
    case "round-robin":
      return turn % queues.length;
    case "least-busy":
      return queues.indexOf(Math.min(...queues));
    case "ip-hash":
      return visitor % queues.length;
  }
}

const RING = 360;

/** FNV-1a with a final mix, so similar names land far apart on the ring. */
export function ringPosition(name: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  return ((hash ^ (hash >>> 16)) >>> 0) % RING;
}

/** The first server at or after the key, going clockwise. */
export function ringOwner(key: string, servers: string[]): string {
  const at = ringPosition(key);
  const sorted = [...servers].sort((a, b) => ringPosition(a) - ringPosition(b));
  return sorted.find((server) => ringPosition(server) >= at) ?? sorted[0];
}

/** The simple alternative: hash modulo the number of servers. */
export const moduloOwner = (key: string, servers: string[]) => servers[ringPosition(key) % servers.length];

export type Eviction = "LRU" | "LFU" | "FIFO";
export interface CacheEntry {
  key: string;
  uses: number;
  lastUsed: number;
  addedAt: number;
}

export function requestKey(entries: CacheEntry[], key: string, now: number, size: number, policy: Eviction): { entries: CacheEntry[]; hit: boolean; evicted: string | null } {
  if (entries.some((entry) => entry.key === key)) {
    return { entries: entries.map((entry) => (entry.key === key ? { ...entry, uses: entry.uses + 1, lastUsed: now } : entry)), hit: true, evicted: null };
  }
  const added: CacheEntry = { key, uses: 1, lastUsed: now, addedAt: now };
  if (entries.length < size) return { entries: [...entries, added], hit: false, evicted: null };
  const victim = [...entries].sort((a, b) => {
    if (policy === "FIFO") return a.addedAt - b.addedAt;
    if (policy === "LFU") return a.uses - b.uses || a.lastUsed - b.lastUsed;
    return a.lastUsed - b.lastUsed;
  })[0];
  return { entries: entries.map((entry) => (entry === victim ? added : entry)), hit: false, evicted: victim.key };
}

/** Which consumer of a group reads each partition. */
export const assignPartitions = (partitions: number, consumers: number): (number | null)[] =>
  Array.from({ length: partitions }, (_, partition) => (consumers === 0 ? null : partition % consumers));

export type AccountEvent = { type: "opened" } | { type: "deposited" | "withdrew" | "fee"; amount: number };

export function replay(events: AccountEvent[], feesRefunded = false): number {
  return events.reduce((balance, event) => {
    if (event.type === "deposited") return balance + event.amount;
    if (event.type === "withdrew") return balance - event.amount;
    if (event.type === "fee") return feesRefunded ? balance : balance - event.amount;
    return balance;
  }, 0);
}
