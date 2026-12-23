import { capacityOf } from "./capacity";
import type { Graph } from "./graph";
import type { Flow, Link, Part, PartKind, SimState, TrafficClass } from "./types";

export const HEALTH_CHECK_SECONDS = 10;
const COLD_BOT_HIT = 0.5;

const ASYNC_KINDS: ReadonlySet<PartKind> = new Set(["queue", "topic", "stream"]);
const FILE_KINDS: ReadonlySet<PartKind> = new Set(["storage", "cdn"]);
/** Their targets are copies of each other. A gateway's targets are different services, which cannot stand in for one another. */
const REROUTING_KINDS: ReadonlySet<PartKind> = new Set(["router", "balancer"]);
const COMPUTE_KINDS: ReadonlySet<PartKind> = new Set(["service", "function", "worker", "balancer", "gateway"]);

export const isAsync = (kind: PartKind) => ASYNC_KINDS.has(kind);

export interface Call {
  link: Link;
  share: number;
}

/** What a part does with one class of request it has accepted. */
export interface Plan {
  /** Share answered here. */
  local: number;
  /** Either/or: the shares plus `local` add up to 1, unless there is nowhere to go. */
  split: Call[];
  /** All of these must succeed. `share` is calls per request. */
  needs: Call[];
  /** Cache checks made before falling back to `split`. */
  lookups: Call[];
}

export type Plans = Record<TrafficClass, Plan>;

const plan = (partial: Partial<Plan>): Plan => ({ local: 0, split: [], needs: [], lookups: [], ...partial });

/** Links meant for this class. A link labelled for the class beats unlabelled ones. */
function linksFor(links: Link[], traffic: TrafficClass): Link[] {
  const label = traffic === "bot" ? "read" : traffic;
  const labelled = links.filter((link) => link.carries === label);
  return labelled.length > 0 ? labelled : links.filter((link) => link.carries === "all");
}

function prefer(links: Link[], graph: Graph, wanted: (kind: PartKind) => boolean): Link[] {
  const matching = links.filter((link) => wanted(graph.byId.get(link.target)!.kind));
  return matching.length > 0 ? matching : links;
}

function splitByWeight(links: Link[], total: number): Call[] {
  const weight = links.reduce((sum, link) => sum + link.weight, 0);
  if (weight === 0) return [];
  return links.map((link) => ({ link, share: (total * link.weight) / weight }));
}

function withoutDeadTargets(links: Link[], state: SimState, graph: Graph): Link[] {
  const alive = links.filter((link) => {
    const target = graph.byId.get(link.target)!;
    return capacityOf(target, state, graph).up || state.parts[target.id].downFor < HEALTH_CHECK_SECONDS;
  });
  return alive.length > 0 ? alive : links;
}

function edgeHitRate(part: Part, state: SimState, traffic: TrafficClass): number {
  if (part.kind !== "cdn" && part.kind !== "cache") return 0;
  const { hitRate, apiHitRate } = part.config;
  const readRate = part.kind === "cache" ? hitRate : apiHitRate;
  const rate: Flow = { read: readRate, write: 0, media: hitRate, bot: readRate * COLD_BOT_HIT };
  return rate[traffic] * state.parts[part.id].warmth;
}

/** Traffic directors: balancers, DNS, CDN, gateways, users, and a cache drawn in front of a database. */
function routerPlan(part: Part, links: Link[], traffic: TrafficClass, state: SimState, graph: Graph): Plan {
  let targets = linksFor(links, traffic);
  if (traffic === "media") targets = prefer(targets, graph, (kind) => FILE_KINDS.has(kind));
  else {
    targets = prefer(targets, graph, (kind) => !FILE_KINDS.has(kind));
    if (traffic !== "write") targets = prefer(targets, graph, (kind) => !isAsync(kind));
  }
  const local = edgeHitRate(part, state, traffic);
  // A cache with nothing behind it is the final answer, right or wrong.
  if (part.kind === "cache" && links.length === 0) return plan({ local: 1 });
  const usable = REROUTING_KINDS.has(part.kind) ? withoutDeadTargets(targets, state, graph) : targets;
  return plan({ local, split: splitByWeight(usable, 1 - local) });
}

/** Application code: check the cache, then the database; hand slow writes to a queue; call other services. */
function computePlan(part: Part, links: Link[], traffic: TrafficClass, state: SimState, graph: Graph): Plan {
  const kindOf = (link: Link) => graph.byId.get(link.target)!.kind;
  const usable = linksFor(links, traffic);
  const files = usable.filter((link) => kindOf(link) === "storage");
  if (traffic === "media") return files.length > 0 ? plan({ split: splitByWeight(files, 1) }) : plan({ local: 1 });

  const databases = usable.filter((link) => kindOf(link) === "database");
  // Caches hold reads, so a lookup is worthwhile even on a link not labelled for this class.
  const caches = usable.filter((link) => kindOf(link) === "cache");
  const data = databases.length > 0 ? databases : files;
  const readThrough = caches.filter((link) => graph.outgoing.get(link.target)!.length > 0);
  const calls = usable.filter((link) => COMPUTE_KINDS.has(kindOf(link))).map((link) => ({ link, share: link.weight }));

  if (traffic === "write") {
    const messages = usable.filter((link) => isAsync(kindOf(link))).map((link) => ({ link, share: 1 }));
    const needs = [...calls, ...messages];
    if (messages.length > 0 && !part.config.writeBoth) return plan({ local: 1, needs });
    const targets = data.length > 0 ? data : readThrough;
    return targets.length > 0 ? plan({ split: splitByWeight(targets, 1), needs }) : plan({ local: 1, needs });
  }

  if (data.length === 0 && readThrough.length > 0) return plan({ split: splitByWeight(readThrough, 1), needs: calls });
  const lookups = splitByWeight(caches, 1);
  const hits = lookups.reduce((sum, { link, share }) => {
    const cache = graph.byId.get(link.target)!;
    if (!capacityOf(cache, state, graph).up) return sum;
    return sum + share * edgeHitRate(cache, state, traffic) * state.parts[cache.id].acceptance;
  }, 0);
  if (data.length === 0) return plan({ local: 1, needs: calls, lookups });
  return plan({ local: hits, split: splitByWeight(data, 1 - hits), needs: calls, lookups });
}

const NOWHERE = plan({ local: 1 });

export function plansFor(part: Part, state: SimState, graph: Graph): Plans {
  const links = graph.outgoing.get(part.id)!;
  const planFor = (traffic: TrafficClass): Plan => {
    switch (part.kind) {
      case "client":
      case "router":
      case "shield":
      case "cdn":
      case "balancer":
      case "gateway":
      case "cache":
        return routerPlan(part, links, traffic, state, graph);
      case "service":
      case "function":
      case "worker":
        return computePlan(part, links, traffic, state, graph);
      default:
        return NOWHERE;
    }
  };
  return { read: planFor("read"), write: planFor("write"), media: planFor("media"), bot: planFor("bot") };
}
