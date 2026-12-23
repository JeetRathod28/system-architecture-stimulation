import type { Edit } from "@/engine/diagnose";
import { clampConfig, MAX_LINKS, MAX_PARTS } from "@/engine/defaults";
import { graphOf, wouldCreateLoop } from "@/engine/graph";
import type { Design, Link, LinkCarries, Part, PartConfig } from "@/engine/types";
import { cardHeight } from "./card";
import { COLUMN, createLink, createPart, linkId, ROW } from "./build";

export function newPartId(design: Design, service: string): string {
  const taken = new Set(design.parts.map((part) => part.id));
  let n = 1;
  while (taken.has(`${service}-${n}`)) n++;
  return `${service}-${n}`;
}

/** Nearest free spot at or below the wanted one, so new parts never cover old ones. */
function freeSpot(design: Design, x: number, y: number): { x: number; y: number } {
  const collides = (top: number) => design.parts.some((part) => Math.abs(part.x - x) < 170 && top < part.y + cardHeight(part) + 12 && top + 100 > part.y - 12);
  let top = y;
  while (collides(top)) top += ROW;
  return { x, y: top };
}

/** When the board is full the design comes back unchanged. */
export function addPart(design: Design, service: string, x: number, y: number, patch?: Partial<PartConfig>): { design: Design; id: string } {
  const id = newPartId(design, service);
  if (design.parts.length >= MAX_PARTS) return { design, id };
  const spot = freeSpot(design, x, y);
  return { design: { ...design, parts: [...design.parts, createPart(id, service, patch, spot.x, spot.y)] }, id };
}

export function removeParts(design: Design, ids: ReadonlySet<string>): Design {
  return {
    parts: design.parts.filter((part) => !ids.has(part.id)),
    links: design.links.filter((link) => !ids.has(link.source) && !ids.has(link.target)),
  };
}

export function patchPart(design: Design, id: string, patch: Partial<PartConfig>): Design {
  return { ...design, parts: design.parts.map((part) => (part.id === id ? { ...part, config: clampConfig({ ...part.config, ...patch }) } : part)) };
}

export function patchLink(design: Design, id: string, patch: { weight?: number; carries?: LinkCarries }): Design {
  return { ...design, links: design.links.map((link) => (link.id === id ? { ...link, ...patch } : link)) };
}

/** Why two parts cannot be connected, or null when they can. */
export function linkProblem(design: Design, source: string, target: string): string | null {
  const { byId } = graphOf(design);
  const from = byId.get(source);
  const to = byId.get(target);
  if (!from || !to) return "That part no longer exists.";
  if (design.links.some((link) => link.source === source && link.target === target)) return "These two are already connected.";
  if (to.kind === "client") return "Traffic starts at users, so nothing can send requests to them.";
  if (from.kind === "database" || from.kind === "storage") return "Databases and storage answer requests. They do not call other parts.";
  if (design.links.length >= MAX_LINKS) return `This board has the most connections it can hold (${MAX_LINKS}).`;
  if (wouldCreateLoop(design, source, target)) return "That would make traffic go round in a circle and never finish.";
  return null;
}

export function connect(design: Design, source: string, target: string): Design {
  return linkProblem(design, source, target) ? design : { ...design, links: [...design.links, createLink(source, target)] };
}

/** Connects two parts even if a line drawn the wrong way round is in the way. That line is removed from the newer part. */
function connectFirmly(design: Design, source: string, target: string): Design {
  if (source === target || !wouldCreateLoop(design, source, target)) return connect(design, source, target);
  const position = (id: string) => design.parts.findIndex((part) => part.id === id);
  const canReach = (from: string, to: string) => from === to || wouldCreateLoop(design, to, from);
  const isInTheWay = position(source) > position(target)
    ? (link: Link) => link.target === source && canReach(target, link.source)
    : (link: Link) => link.source === target && canReach(link.target, source);
  return connect({ ...design, links: design.links.filter((link) => !isInTheWay(link)) }, source, target);
}

function shiftRight(design: Design, fromX: number): Design {
  return { ...design, parts: design.parts.map((part) => (part.x >= fromX ? { ...part, x: part.x + COLUMN } : part)) };
}

/** A part the learner already put on the board but has not finished connecting, so a fix can use it instead of adding a twin. */
function unfinished(design: Design, service: string, isNeighbour: (id: string) => boolean): Part | undefined {
  return design.parts.find((part) => part.service === service
    && (isNeighbour(part.id) || !design.links.some((link) => link.target === part.id) || !design.links.some((link) => link.source === part.id)));
}

function insert(design: Design, anchor: Part, service: string, side: "before" | "after", patch?: Partial<PartConfig>): { design: Design; id: string } {
  const before = side === "before";
  if (design.parts.length >= MAX_PARTS) return { design, id: anchor.id };
  const hasLink = (source: string, target: string) => design.links.some((link) => link.source === source && link.target === target);
  const existing = unfinished(design, service, (id) => id !== anchor.id && (before ? hasLink(id, anchor.id) : hasLink(anchor.id, id)));
  const placed = existing && existing.id !== anchor.id
    ? { design: patch ? patchPart(design, existing.id, patch) : design, id: existing.id }
    : addPart(shiftRight(design, before ? anchor.x : anchor.x + 1), service, before ? anchor.x : anchor.x + COLUMN, anchor.y, patch);

  const isRerouted = (link: Link) => (before ? link.target === anchor.id && link.source !== placed.id : link.source === anchor.id && link.target !== placed.id);
  let next: Design = { ...placed.design, links: design.links.filter((link) => !isRerouted(link)) };
  for (const link of design.links.filter(isRerouted)) {
    const [source, target] = before ? [link.source, placed.id] : [placed.id, link.target];
    if (next.links.some((other) => other.source === source && other.target === target)) continue;
    next = patchLink(connectFirmly(next, source, target), linkId(source, target), { carries: link.carries, weight: link.weight });
  }
  return { design: before ? connectFirmly(next, placed.id, anchor.id) : connectFirmly(next, anchor.id, placed.id), id: placed.id };
}

type SimpleEdit = Extract<Edit, { type: "config" | "remove" | "link" | "unlink" }>;

function applySimpleEdit(design: Design, edit: SimpleEdit): Design {
  switch (edit.type) {
    case "config":
      return patchPart(design, edit.partId, edit.patch);
    case "remove":
      return removeParts(design, new Set([edit.partId]));
    case "unlink":
      return { ...design, links: design.links.filter((link) => link.source !== edit.source || link.target !== edit.target) };
    case "link": {
      const linked = connectFirmly(design, edit.source, edit.target);
      return edit.carries ? patchLink(linked, linkId(edit.source, edit.target), { carries: edit.carries }) : linked;
    }
  }
}

function hasSettings(part: Part, patch: Partial<PartConfig> = {}): boolean {
  return Object.entries(patch).every(([key, wanted]) => {
    const actual = part.config[key as keyof PartConfig];
    if (typeof wanted === "boolean" || typeof actual === "boolean") return actual === wanted;
    // More than asked for is fine. Zero means "bring it down to nothing".
    return wanted === 0 ? actual <= 0.05 : actual >= wanted;
  });
}

/** Whether the design already contains what these edits would add, connected and set up, however the learner got there. */
export function editsAreDone(design: Design, edits: Edit[]): boolean {
  const { byId, incoming, outgoing } = graphOf(design);
  const ready = (id: string, service: string, patch?: Partial<PartConfig>) => {
    const part = byId.get(id);
    return part !== undefined && part.service === service && hasSettings(part, patch);
  };
  return edits.every((edit) => {
    switch (edit.type) {
      case "config": {
        const part = byId.get(edit.partId);
        return part !== undefined && hasSettings(part, edit.patch);
      }
      case "insertBefore": {
        const callers = incoming.get(edit.partId) ?? [];
        return callers.length > 0 && callers.every((link) => ready(link.source, edit.service, edit.patch) && incoming.get(link.source)!.length > 0);
      }
      case "insertAfter": {
        const targets = outgoing.get(edit.partId) ?? [];
        return targets.length > 0 && targets.every((link) => ready(link.target, edit.service, edit.patch) && outgoing.get(link.target)!.length > 0);
      }
      case "attach":
        return edit.callers.every((caller) => (outgoing.get(caller) ?? []).some((link) => ready(link.target, edit.service, edit.patch)));
      case "add":
        return ready(edit.id, edit.service, edit.patch);
      case "remove":
        return !byId.has(edit.partId);
      case "unlink":
        return !design.links.some((link) => link.source === edit.source && link.target === edit.target);
      case "link":
        return design.links.some((link) => link.source === edit.source && link.target === edit.target && (!edit.carries || link.carries === edit.carries));
    }
  });
}

/** `$last` in callers means the part added by the previous edit; a service of `#id` links to an existing part. */
export function applyEdits(design: Design, edits: Edit[]): Design {
  let current = design;
  let lastAdded: string | null = null;
  for (const edit of edits) {
    if (edit.type === "config" || edit.type === "remove" || edit.type === "link" || edit.type === "unlink") {
      current = applySimpleEdit(current, edit);
      continue;
    }
    if (edit.type === "insertBefore" || edit.type === "insertAfter") {
      const anchor = current.parts.find((part) => part.id === edit.partId);
      if (!anchor) continue;
      const inserted = insert(current, anchor, edit.service, edit.type === "insertBefore" ? "before" : "after", edit.patch);
      current = inserted.design;
      lastAdded = inserted.id;
    } else if (edit.type === "add") {
      lastAdded = edit.id;
      if (current.parts.some((part) => part.id === edit.id)) {
        if (edit.patch) current = patchPart(current, edit.id, edit.patch);
        continue;
      }
      const right = Math.max(0, ...current.parts.map((part) => part.x));
      const spot = freeSpot(current, right, ROW);
      current = { ...current, parts: [...current.parts, createPart(edit.id, edit.service, edit.patch, spot.x, spot.y)] };
    } else {
      const callers = edit.callers.map((id) => (id === "$last" ? lastAdded : id)).filter((id): id is string => id !== null);
      const anchor = current.parts.find((part) => part.id === callers[0]);
      if (!anchor) continue;
      let targetId = edit.service.startsWith("#") ? edit.service.slice(1) : null;
      const { service } = edit;
      const board: Design = current;
      const existing = targetId ? undefined : board.parts.find((part) => part.service === service
        && (board.links.every((link) => link.target !== part.id) || board.links.some((link) => link.target === part.id && callers.includes(link.source))) && !callers.includes(part.id));
      if (existing) {
        targetId = existing.id;
        if (edit.patch) current = patchPart(current, existing.id, edit.patch);
      }
      if (!targetId) {
        const added = addPart(current, edit.service, anchor.x + COLUMN, anchor.y + ROW, edit.patch);
        current = added.design;
        targetId = added.id;
      }
      for (const caller of callers) current = connectFirmly(current, caller, targetId);
      lastAdded = targetId;
    }
  }
  return current;
}
