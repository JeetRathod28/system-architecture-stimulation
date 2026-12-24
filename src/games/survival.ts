import { createStore } from "zustand/vanilla";
import { arrange, build } from "@/design/build";
import { applyEdits, patchPart } from "@/design/edits";
import type { Edit } from "@/engine/diagnose";
import type { Design, SimEvent } from "@/engine/types";
import { createSimulator, type SimulatorStore } from "@/store/simulator";

export const WAVE_SECONDS = 40;
export const START_HEARTS = 3;
export const START_COINS = 40;
/** A wave that serves fewer visitors than this costs a heart. */
export const PASS_MARK = 0.9;
const MOST_SERVERS = 60;

export interface Wave {
  title: string;
  /** Shown before the wave, so the player can prepare. Names in braces follow the chosen set. */
  forecast: string;
  /** Shown when the wave went wrong. */
  tip: string;
  lesson: string;
  users: number;
  bots: number;
  writeShare: number;
  mediaShare: number;
  events?: { at: number; event: SimEvent }[];
  /** Coins for serving everyone. Serving half pays half. */
  reward: number;
}

export const WAVES: Wave[] = [
  { title: "Opening day", forecast: "300 visitors a second. Your one server can do about 500.", tip: "One server is enough here.", lesson: "one-server", users: 300, bots: 0, writeShare: 0.1, mediaShare: 0, reward: 90 },
  { title: "Morning rush", forecast: "900 visitors a second. That is too much for one server, and visitors only know one address.", tip: "Two servers need a load balancer in front. Without it, the second one sits idle.", lesson: "bigger-or-more", users: 900, bots: 0, writeShare: 0.1, mediaShare: 0, reward: 140 },
  { title: "Photos go viral", forecast: "1,000 a second, and 7 in 10 want a photo. Sending a photo is four times the work of a page.", tip: "A CDN sends photos from close to the visitor, so your servers never see them.", lesson: "cdn", users: 1000, bots: 0, writeShare: 0.05, mediaShare: 0.7, reward: 170 },
  { title: "Bot attack", forecast: "1,000 real visitors, and 6,000 bots a second copying your prices.", tip: "A firewall stops most bots at the door. Buying servers for bots is a waste.", lesson: "bots", users: 1000, bots: 6000, writeShare: 0.1, mediaShare: 0.3, reward: 180 },
  { title: "Front page news", forecast: "5,000 a second, nearly all reading the same story. The database can answer about 2,000.", tip: "A cache remembers popular answers. More servers alone only push the database harder.", lesson: "caching", users: 5000, bots: 0, writeShare: 0.02, mediaShare: 0.3, reward: 210 },
  { title: "Power cut", forecast: "4,000 a second, and halfway through one data centre goes dark. Anything with no copy elsewhere is gone.", tip: "Spread over two zones, and keep enough servers for losing half of them.", lesson: "failure", users: 4000, bots: 0, writeShare: 0.05, mediaShare: 0.3, events: [{ at: 20, event: { type: "zone", down: true } }], reward: 230 },
  { title: "Checkout sale", forecast: "2,600 a second, and half of them are placing orders. A cache cannot help with saving.", tip: "Every write goes to the primary database. Shards split the writing between several.", lesson: "sharding", users: 2600, bots: 0, writeShare: 0.5, mediaShare: 0.2, reward: 250 },
  { title: "The cricket final", forecast: "Everything at once: 12,000 a second, mostly video, with 6,000 bots, and a data centre fails near the end.", tip: "Each earlier fix has a job tonight: firewall, CDN, cache, zones and enough servers.", lesson: "capstone", users: 12_000, bots: 6000, writeShare: 0.05, mediaShare: 0.7, events: [{ at: 24, event: { type: "zone", down: true } }], reward: 0 },
];

export interface ShopItem {
  id: string;
  name: string;
  /** Logo to show. */
  service: string;
  text: string;
  price: number;
  /** Can be bought many times, up to a limit. */
  repeatable?: true;
  /** Null when it cannot be bought (again). */
  edits: (design: Design) => Edit[] | null;
}

const partOf = (design: Design, id: string) => design.parts.find((part) => part.id === id)!;
const owns = (design: Design, service: string) => design.parts.some((part) => part.service === service);
const moreServers = (count: number) => (design: Design): Edit[] | null => {
  const { instances } = partOf(design, "app").config;
  return instances + count > MOST_SERVERS ? null : [{ type: "config", partId: "app", patch: { instances: instances + count } }];
};

export const SHOP: ShopItem[] = [
  { id: "server", name: "1 server", service: "ec2", text: "Does about 500 requests a second.", price: 20, repeatable: true, edits: moreServers(1) },
  { id: "servers", name: "5 servers", service: "ec2", text: "Cheaper by the box.", price: 85, repeatable: true, edits: moreServers(5) },
  { id: "balancer", name: "{elb}", service: "elb", text: "One address in front of many servers.", price: 30, edits: (d) => (owns(d, "elb") ? null : [{ type: "insertBefore", partId: "app", service: "elb" }]) },
  { id: "cdn", name: "{cloudfront}", service: "cloudfront", text: "Sends photos and video from nearby.", price: 90, edits: (d) => (owns(d, "cloudfront") ? null : [{ type: "insertAfter", partId: "users", service: "cloudfront" }, { type: "add", id: "s3-1", service: "s3" }, { type: "link", source: "cloudfront-1", target: "s3-1" }]) },
  { id: "firewall", name: "{waf}", service: "waf", text: "Turns bots away at the door.", price: 80, edits: (d) => (owns(d, "waf") ? null : [{ type: "insertAfter", partId: "users", service: "waf", patch: { strictness: 0.7 } }]) },
  { id: "cache", name: "{elasticache}", service: "elasticache", text: "Remembers popular answers.", price: 90, edits: (d) => (owns(d, "elasticache") ? null : [{ type: "attach", callers: ["app"], service: "elasticache" }]) },
  { id: "replica", name: "Read replica", service: "rds", text: "A copy of the database that answers reads.", price: 70, repeatable: true, edits: (d) => { const { replicas } = partOf(d, "db").config; return replicas >= 4 ? null : [{ type: "config", partId: "db", patch: { replicas: replicas + 1 } }]; } },
  { id: "shard", name: "Database shard", service: "rds", text: "Splits the saving over one more database.", price: 90, repeatable: true, edits: (d) => { const { shards } = partOf(d, "db").config; return shards >= 6 ? null : [{ type: "config", partId: "db", patch: { shards: shards + 1 } }]; } },
  { id: "zones", name: "Second data centre", service: "ec2", text: "Half of everything moves to another zone.", price: 110, edits: (d) => (partOf(d, "app").config.zones > 1 ? null : [{ type: "config", partId: "app", patch: { zones: 2 } }, { type: "config", partId: "db", patch: { zones: 2 } }]) },
];

export const START_DESIGN = build({ users: ["users", { writeShare: 0.1, mediaShare: 0 }], app: "ec2", db: "rds" }, "users > app > db");

/** Whatever joins after the second data centre was bought is spread over both as well. */
function spread(design: Design): Design {
  const cache = design.parts.find((part) => part.service === "elasticache");
  return cache && partOf(design, "app").config.zones > 1 && cache.config.zones === 1 ? patchPart(design, cache.id, { zones: 2, instances: 2 }) : design;
}

export function purchase(design: Design, item: ShopItem): Design | null {
  const edits = item.edits(design);
  if (!edits) return null;
  // Always tidied, because more copies make a card taller.
  return arrange(spread(applyEdits(design, edits)));
}

export interface WaveResult {
  title: string;
  success: number;
  survived: boolean;
}

export interface SurvivalState {
  phase: "plan" | "wave" | "won" | "lost";
  /** Index in WAVES of the wave that is next or running. */
  wave: number;
  hearts: number;
  coins: number;
  /** Visitors served in the whole game. */
  served: number;
  results: WaveResult[];
  start: () => void;
  buy: (itemId: string) => void;
  again: () => void;
}

/** The game keeps score, and the ordinary simulator does the rest. */
export function createSurvival(): { sim: SimulatorStore; game: ReturnType<typeof createGame> } {
  const sim = createSimulator({ design: START_DESIGN, traffic: { usersRps: WAVES[0].users, botRps: 0 }, running: false });
  return { sim, game: createGame(sim) };
}

function createGame(sim: SimulatorStore) {
  const opening = { phase: "plan" as const, wave: 0, hearts: START_HEARTS, coins: START_COINS, served: 0, results: [] };
  let seen = 0;
  let tally = { served: 0, offered: 0 };

  const game = createStore<SurvivalState>((set, get) => ({
    ...opening,
    start: () => {
      const { phase, wave } = get();
      if (phase !== "plan") return;
      const { users, bots, writeShare, mediaShare } = WAVES[wave];
      seen = 0;
      tally = { served: 0, offered: 0 };
      sim.getState().edit((design) => patchPart(design, "users", { writeShare, mediaShare }));
      // A restart also repairs whatever the previous wave broke.
      sim.getState().restart({ usersRps: users, botRps: bots });
      set({ phase: "wave" });
      sim.getState().setRunning(true);
    },
    buy: (itemId) => {
      const { phase, coins } = get();
      const item = SHOP.find((candidate) => candidate.id === itemId);
      if (!item || coins < item.price || (phase !== "plan" && phase !== "wave")) return;
      const design = purchase(sim.getState().design, item);
      if (!design) return;
      set({ coins: coins - item.price });
      sim.getState().edit(() => design);
      // Between waves the clock stands still, so show the new part working once.
      if (phase === "plan") sim.getState().advance(0.25);
    },
    again: () => {
      sim.getState().load(START_DESIGN, { usersRps: WAVES[0].users, botRps: 0 });
      sim.getState().setRunning(false);
      sim.getState().advance(0.25);
      set(opening);
    },
  }));

  sim.subscribe(({ metrics }, previous) => {
    const { phase, wave, coins, served, hearts, results } = game.getState();
    if (phase !== "wave" || !metrics || metrics === previous.metrics || metrics.time <= seen) return;
    const seconds = metrics.time - seen;
    for (const { at, event } of WAVES[wave].events ?? []) if (at > seen && at <= metrics.time) sim.getState().send(event);
    seen = metrics.time;
    tally = { served: tally.served + metrics.users.served * seconds, offered: tally.offered + metrics.users.offered * seconds };
    const earned = (WAVES[wave].reward * metrics.successRate * seconds) / WAVE_SECONDS;
    game.setState({ coins: coins + earned, served: served + metrics.users.served * seconds });
    if (metrics.time < WAVE_SECONDS) return;

    sim.getState().setRunning(false);
    const success = tally.offered > 0 ? tally.served / tally.offered : 0;
    const survived = success >= PASS_MARK;
    const left = survived ? hearts : hearts - 1;
    const isLast = wave === WAVES.length - 1;
    game.setState({
      hearts: left,
      results: [...results, { title: WAVES[wave].title, success, survived }],
      phase: left === 0 ? "lost" : isLast ? "won" : "plan",
      wave: left === 0 || isLast ? wave : wave + 1,
    });
  });
  return game;
}

export const survivalStars = ({ phase, hearts }: Pick<SurvivalState, "phase" | "hearts">) => (phase === "won" ? hearts : 0);
