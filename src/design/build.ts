import { cardHeight } from "./card";
import { getService } from "@/content/services";
import { clampConfig, defaultConfig } from "@/engine/defaults";
import { graphOf } from "@/engine/graph";
import { LINK_CARRIES, type Design, type Link, type LinkCarries, type Part, type PartConfig } from "@/engine/types";

export const COLUMN = 226;
export const ROW = 136;
const GAP = 28;

export function createPart(id: string, serviceId: string, config: Partial<PartConfig> = {}, x = 0, y = 0): Part {
  const service = getService(serviceId);
  if (!service.kind) throw new Error(`"${serviceId}" cannot be placed on the canvas`);
  return { id, kind: service.kind, service: serviceId, x, y, config: clampConfig({ ...defaultConfig(service.kind), ...service.config, ...config }) };
}

export const linkId = (source: string, target: string) => `${source}-${target}`;

export function createLink(source: string, target: string, carries: LinkCarries = "all", weight = 1): Link {
  return { id: linkId(source, target), source, target, carries, weight };
}

type PartSpec = string | [service: string, config: Partial<PartConfig>];

/**
 * Compact way to write a design:
 *   build({ u: "users", app: ["ec2", { instances: 3 }], db: "rds" }, "u > app > db")
 * Separate chains with ";". Add ":write", ":read" or ":media" to limit what the last link of a chain carries.
 */
export function build(parts: Record<string, PartSpec>, links: string): Design {
  const design: Design = {
    parts: Object.entries(parts).map(([id, spec]) => (typeof spec === "string" ? createPart(id, spec) : createPart(id, ...spec))),
    links: links.split(";").map((chain) => chain.trim()).filter(Boolean).flatMap(parseChain),
  };
  for (const { source, target } of design.links) {
    if (!parts[source] || !parts[target]) throw new Error(`Link ${source} > ${target} names a part that does not exist`);
  }
  return arrange(design);
}

function parseChain(chain: string): Link[] {
  const [path, carries = "all"] = chain.split(":").map((text) => text.trim());
  if (!(LINK_CARRIES as readonly string[]).includes(carries)) throw new Error(`Unknown traffic "${carries}" in "${chain}"`);
  const ids = path.split(">").map((id) => id.trim());
  return ids.slice(1).map((target, i) => createLink(ids[i], target, i === ids.length - 2 ? (carries as LinkCarries) : "all"));
}

/** Places parts in columns, left to right, in the order traffic reaches them. */
export function arrange(design: Design): Design {
  const { order, incoming } = graphOf(design);
  const column = new Map<string, number>();
  for (const part of order) {
    const callers = incoming.get(part.id)!.map((link) => column.get(link.source)! + 1);
    column.set(part.id, Math.max(0, ...callers));
  }
  const middle = new Map<string, number>();
  const columns = Math.max(0, ...column.values()) + 1;
  for (let c = 0; c < columns; c++) {
    const members = order.filter((part) => column.get(part.id) === c);
    // Sitting level with the average caller keeps lines from crossing.
    const wish = (part: Part) => {
      const levels = incoming.get(part.id)!.map((link) => middle.get(link.source)!);
      return levels.length > 0 ? levels.reduce((a, b) => a + b, 0) / levels.length : 0;
    };
    const sorted = members.map((part) => ({ part, wish: wish(part) })).sort((a, b) => a.wish - b.wish);
    const height = sorted.reduce((sum, { part }) => sum + cardHeight(part) + GAP, -GAP);
    let top = -height / 2;
    for (const { part } of sorted) {
      middle.set(part.id, top + cardHeight(part) / 2);
      top += cardHeight(part) + GAP;
    }
  }
  return { ...design, parts: design.parts.map((part) => ({ ...part, x: column.get(part.id)! * COLUMN, y: middle.get(part.id)! - cardHeight(part) / 2 })) };
}
