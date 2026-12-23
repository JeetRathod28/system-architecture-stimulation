import type { Design, Link, Part } from "./types";

export interface Graph {
  /** Parts ordered so that every part comes after everything that calls it. */
  order: Part[];
  byId: Map<string, Part>;
  outgoing: Map<string, Link[]>;
  incoming: Map<string, Link[]>;
}

// Designs are never mutated, so a graph stays valid for as long as its design object lives.
const graphs = new WeakMap<Design, Graph>();

export function graphOf(design: Design): Graph {
  const known = graphs.get(design);
  if (known) return known;

  const byId = new Map(design.parts.map((part) => [part.id, part]));
  const outgoing = new Map<string, Link[]>(design.parts.map((part) => [part.id, []]));
  const incoming = new Map<string, Link[]>(design.parts.map((part) => [part.id, []]));
  for (const link of design.links) {
    outgoing.get(link.source)?.push(link);
    incoming.get(link.target)?.push(link);
  }

  const waitingFor = new Map(design.parts.map((part) => [part.id, incoming.get(part.id)!.length]));
  const order = design.parts.filter((part) => waitingFor.get(part.id) === 0);
  for (let i = 0; i < order.length; i++) {
    for (const link of outgoing.get(order[i].id)!) {
      const left = waitingFor.get(link.target)! - 1;
      waitingFor.set(link.target, left);
      if (left === 0) order.push(byId.get(link.target)!);
    }
  }

  const graph = { order, byId, outgoing, incoming };
  graphs.set(design, graph);
  return graph;
}

export function hasLoop(design: Design): boolean {
  return graphOf(design).order.length < design.parts.length;
}

export function wouldCreateLoop(design: Design, source: string, target: string): boolean {
  const { outgoing } = graphOf(design);
  const seen = new Set<string>();
  const queue = [target];
  while (queue.length > 0) {
    const id = queue.pop()!;
    if (id === source) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const link of outgoing.get(id) ?? []) queue.push(link.target);
  }
  return false;
}
