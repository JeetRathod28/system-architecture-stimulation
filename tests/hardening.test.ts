import { describe, expect, it } from "vitest";
import { build } from "@/design/build";
import { MAX_TILES, tilesFor } from "@/design/card";
import { addPart, connect, linkProblem } from "@/design/edits";
import { MAX_LINKS, MAX_PARTS, MAX_RPS } from "@/engine/defaults";
import { parseFile, serialise } from "@/store/files";
import { createSimulator } from "@/store/simulator";
import type { Design } from "@/engine/types";
import { design, last, run } from "./engine/helpers";

const starter = build({ users: "users", app: "ec2" }, "users > app");

describe("tiles", () => {
  const huge = design({ u: ["client"], lb: ["balancer"], app: ["service", { instances: 10_000 }] }, "u>lb", "lb>app");
  const app = huge.parts[2];

  it("lists only what is drawn, however many servers there are", () => {
    const metrics = last(run(huge, { usersRps: 100 }, 1)).parts.app;
    const started = performance.now();
    for (let i = 0; i < 2000; i++) tilesFor(app, { ...metrics, totalInstances: 100_000, healthyInstances: 100_000 }, 100_000);
    expect(performance.now() - started).toBeLessThan(500);
    expect(tilesFor(app, metrics, 10_000).tiles).toHaveLength(MAX_TILES - 1);
  });
  it("always shows at least one of each state when they do not all fit", () => {
    const metrics = last(run(huge, { usersRps: 100 }, 1)).parts.app;
    const { tiles, counts } = tilesFor(app, { ...metrics, healthyInstances: 1, idleInstances: 9_998, startingInstances: 0 }, 10_000);
    expect(new Set(tiles.map((tile) => tile.state))).toEqual(new Set(["working", "idle", "dead"]));
    expect(counts).toMatchObject({ working: 1, idle: 9_998, dead: 1 });
  });
});

describe("whatever the board allows can be saved and opened again", () => {
  it("stops at the most parts a file may hold", () => {
    let full: Design = starter;
    for (let i = 0; i < MAX_PARTS + 20; i++) full = addPart(full, "ec2", 0, 0).design;
    expect(full.parts).toHaveLength(MAX_PARTS);
    expect(parseFile(serialise({ design: full, traffic: { usersRps: 1, botRps: 0 } })).ok).toBe(true);
  });
  it("refuses one connection too many, with a reason", () => {
    const crowded = { ...starter, links: Array.from({ length: MAX_LINKS }, (_, i) => ({ ...starter.links[0], id: `x-${i}` })) };
    const added = addPart(crowded, "rds", 0, 0);
    expect(linkProblem(added.design, "app", added.id)).toMatch(/most connections/);
    expect(connect(added.design, "app", added.id)).toBe(added.design);
  });
  it("keeps traffic within what a file may hold", () => {
    const store = createSimulator({ design: starter, traffic: { usersRps: MAX_RPS, botRps: 0 } });
    store.getState().send({ type: "bots", botRps: MAX_RPS * 3 });
    const { design: d, sim } = store.getState();
    expect(parseFile(serialise({ design: d, traffic: sim.traffic })).ok).toBe(true);
  });
});

it("undo brings back the design that an import replaced", () => {
  const store = createSimulator({ design: starter, traffic: { usersRps: 1, botRps: 0 } });
  store.getState().load(build({ users: "users" }, ""), { usersRps: 5, botRps: 0 }, { canUndo: true });
  expect(store.getState().design.parts).toHaveLength(1);
  store.getState().undo();
  expect(store.getState().design).toBe(starter);
});

it("keeps response times finite in absurdly long chains", () => {
  const ids = Array.from({ length: 140 }, (_, i) => `s${i}`);
  const chain = design(
    { u: ["client"], ...Object.fromEntries(ids.map((id) => [id, ["service", { retries: 5, capacity: 1 }] as ["service", object]])) },
    "u>s0", ...ids.slice(1).map((id, i) => `s${i}>${id}`),
  );
  chain.links.forEach((link) => (link.weight = 100));
  const metrics = last(run(chain, { usersRps: 1000 }, 3));
  for (const part of Object.values(metrics.parts)) expect(Number.isFinite(part.latency)).toBe(true);
});
