import { requestKey, type CacheEntry, type Eviction } from "@/components/demos/concept-logic";

export const SLOTS = 4;
const REQUESTS_PER_TREND = 12;
const TREND_CHANCE = 0.8;

export const VIDEOS = [
  { id: "cricket", name: "Cricket", picture: "🏏" },
  { id: "news", name: "News", picture: "📰" },
  { id: "music", name: "Music", picture: "🎸" },
  { id: "cooking", name: "Cooking", picture: "🍳" },
  { id: "travel", name: "Travel", picture: "🧳" },
  { id: "comedy", name: "Comedy", picture: "🎭" },
  { id: "cats", name: "Cats", picture: "🐈" },
  { id: "chess", name: "Chess", picture: "♟️" },
] as const;
export const videoOf = (id: string) => VIDEOS.find((video) => video.id === id)!;

const TRENDS = [
  { headline: "Match day: cricket, news and comedy are trending", favourites: ["cricket", "news", "comedy"] },
  { headline: "Rainy evening: cats, cooking and music are trending", favourites: ["cats", "cooking", "music"] },
  { headline: "Holiday morning: travel, music and chess are trending", favourites: ["travel", "music", "chess"] },
] as const;

export interface CacheRound {
  requests: string[];
  /** Headline shown from this request on. */
  headlines: { from: number; text: string }[];
}

export function makeCacheRound(random: () => number): CacheRound {
  const first = Math.floor(random() * TRENDS.length);
  const requests: string[] = [];
  const headlines: CacheRound["headlines"] = [];
  for (let t = 0; t < TRENDS.length; t++) {
    const { headline, favourites } = TRENDS[(first + t) % TRENDS.length];
    headlines.push({ from: requests.length, text: headline });
    for (let i = 0; i < REQUESTS_PER_TREND; i++) {
      const pool: readonly string[] = random() < TREND_CHANCE ? favourites : VIDEOS.map((video) => video.id);
      const fresh = pool.filter((id) => id !== requests.at(-1));
      requests.push(fresh[Math.floor(random() * fresh.length)]);
    }
  }
  return { requests, headlines };
}

export const headlineAt = ({ headlines }: CacheRound, turn: number) => headlines.findLast(({ from }) => from <= turn)!.text;

/** Null when the player must first choose what to throw out. */
export function request(entries: CacheEntry[], id: string, now: number, victim?: string): { entries: CacheEntry[]; hit: boolean } | null {
  if (entries.some((entry) => entry.key === id) || entries.length < SLOTS) return requestKey(entries, id, now, SLOTS, "LRU");
  if (!entries.some((entry) => entry.key === victim)) return null;
  return { entries: entries.map((entry) => (entry.key === victim ? { key: id, uses: 1, lastUsed: now, addedAt: now } : entry)), hit: false };
}

export function policyHits(requests: string[], policy: Eviction): number {
  let entries: CacheEntry[] = [];
  let hits = 0;
  requests.forEach((id, now) => {
    const result = requestKey(entries, id, now, SLOTS, policy);
    entries = result.entries;
    if (result.hit) hits++;
  });
  return hits;
}

/** Knows the future: throws out whatever is needed again last. No real cache can do this. */
export function perfectHits(requests: string[]): number {
  let kept: string[] = [];
  let hits = 0;
  requests.forEach((id, now) => {
    if (kept.includes(id)) return void hits++;
    if (kept.length === SLOTS) {
      const nextUse = (key: string) => { const at = requests.indexOf(key, now + 1); return at === -1 ? Infinity : at; };
      const victim = kept.reduce((a, b) => (nextUse(b) > nextUse(a) ? b : a));
      kept = kept.filter((key) => key !== victim);
    }
    kept = [...kept, id];
  });
  return hits;
}

export function cacheStars(you: number, lru: number, lfu: number): number {
  if (you >= Math.max(lru, lfu)) return 3;
  if (you >= Math.min(lru, lfu)) return 2;
  return you >= Math.min(lru, lfu) * 0.75 ? 1 : 0;
}
