import { findService } from "@/content/services";
import { clampConfig, defaultConfig, LIMITS, MAX_LINKS, MAX_PARTS, MAX_RPS } from "@/engine/defaults";
import { hasLoop } from "@/engine/graph";
import { LINK_CARRIES, type Design, type Link, type LinkCarries, type Part, type PartConfig, type Traffic } from "@/engine/types";

/** Files come from outside the app, so nothing in them is trusted until every field is checked. */
const FORMAT = "system-design-simulator";
const VERSION = 1;
export const MAX_FILE_BYTES = 512 * 1024;
const MAX_POSITION = 1e6;
const ID_PATTERN = /^[A-Za-z][A-Za-z0-9-]{0,59}$/;

export interface Snapshot {
  design: Design;
  traffic: Traffic;
}

export type ParseResult = { ok: true; value: Snapshot } | { ok: false; error: string };

class InvalidFile extends Error {}

function fail(message: string): never {
  throw new InvalidFile(message);
}

export function serialise({ design, traffic }: Snapshot): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, design, traffic }, null, 2);
}

export function parseFile(text: string): ParseResult {
  if (text.length > MAX_FILE_BYTES) return { ok: false, error: "This file is too large to be a saved design." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file is not a saved design. Choose a .json file exported from here." };
  }
  try {
    return { ok: true, value: readSnapshot(raw) };
  } catch (error) {
    if (error instanceof InvalidFile) return { ok: false, error: `This design cannot be opened: ${error.message}` };
    throw error;
  }
}

function fields<K extends string>(value: unknown, keys: readonly K[], where: string): Record<K, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(`${where} is not in the expected shape.`);
  const found = Object.keys(value);
  if (found.length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) fail(`${where} has missing or unknown fields.`);
  return value as Record<K, unknown>;
}

function number(value: unknown, min: number, max: number, where: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) fail(`${where} is out of range.`);
  return value;
}

function id(value: unknown, where: string): string {
  if (typeof value !== "string" || !ID_PATTERN.test(value) || value in {}) fail(`${where} has an invalid name.`);
  return value;
}

function list(value: unknown, max: number, where: string): unknown[] {
  if (!Array.isArray(value)) fail(`${where} is not a list.`);
  if (value.length > max) fail(`there are more than ${max} ${where}.`);
  return value;
}

function readConfig(value: unknown, where: string): PartConfig {
  const template = defaultConfig("client");
  const raw = fields(value, Object.keys(template) as (keyof PartConfig)[], `the settings of ${where}`);
  for (const [key, example] of Object.entries(template)) {
    const setting = raw[key as keyof PartConfig];
    if (typeof example === "boolean") {
      if (typeof setting !== "boolean") fail(`"${key}" of ${where} should be on or off.`);
    } else {
      const { min, max } = LIMITS[key as keyof typeof LIMITS];
      number(setting, min, max, `"${key}" of ${where}`);
    }
  }
  return clampConfig(raw as unknown as PartConfig);
}

function readPart(value: unknown): Part {
  const raw = fields(value, ["id", "kind", "service", "x", "y", "config"], "a part");
  const partId = id(raw.id, "a part");
  const service = typeof raw.service === "string" ? findService(raw.service) : undefined;
  if (!service?.kind || service.kind !== raw.kind) fail(`${partId} uses an unknown service.`);
  return {
    id: partId,
    kind: service.kind,
    service: service.id,
    x: number(raw.x, -MAX_POSITION, MAX_POSITION, `the position of ${partId}`),
    y: number(raw.y, -MAX_POSITION, MAX_POSITION, `the position of ${partId}`),
    config: readConfig(raw.config, partId),
  };
}

function readLink(value: unknown): Link {
  const raw = fields(value, ["id", "source", "target", "weight", "carries"], "a connection");
  if (!LINK_CARRIES.includes(raw.carries as LinkCarries)) fail("a connection carries an unknown kind of traffic.");
  return {
    id: typeof raw.id === "string" && raw.id.length <= 130 ? raw.id : fail("a connection has an invalid name."),
    source: id(raw.source, "a connection"),
    target: id(raw.target, "a connection"),
    weight: number(raw.weight, 0, 100, "a connection's weight"),
    carries: raw.carries as LinkCarries,
  };
}

function readSnapshot(value: unknown): Snapshot {
  const raw = fields(value, ["format", "version", "design", "traffic"], "the file");
  if (raw.format !== FORMAT || raw.version !== VERSION) fail("it was made by a different version of the simulator.");

  const rawDesign = fields(raw.design, ["parts", "links"], "the design");
  const parts = list(rawDesign.parts, MAX_PARTS, "parts").map(readPart);
  const links = list(rawDesign.links, MAX_LINKS, "connections").map(readLink);
  const ids = new Set(parts.map((part) => part.id));
  if (ids.size !== parts.length) fail("two parts share a name.");
  if (new Set(links.map((link) => link.id)).size !== links.length) fail("two connections share a name.");
  for (const link of links) {
    if (link.id !== `${link.source}-${link.target}`) fail("a connection has an invalid name.");
    if (!ids.has(link.source) || !ids.has(link.target)) fail("a connection points to a part that does not exist.");
  }
  const design = { parts, links };
  if (hasLoop(design)) fail("its connections go round in a circle.");

  const rawTraffic = fields(raw.traffic, ["usersRps", "botRps"], "the traffic");
  return { design, traffic: { usersRps: number(rawTraffic.usersRps, 0, MAX_RPS, "user traffic"), botRps: number(rawTraffic.botRps, 0, MAX_RPS, "bot traffic") } };
}
