import { beforeEach, describe, expect, it, vi } from "vitest";
import { build } from "@/design/build";
import { patchPart } from "@/design/edits";
import { MAX_FILE_BYTES, parseFile, serialise } from "@/store/files";
import { createSimulator } from "@/store/simulator";

const design = build({ u: "users", lb: "elb", app: "ec2", db: "rds" }, "u > lb > app > db");
const traffic = { usersRps: 100, botRps: 0 };
const make = () => createSimulator({ design, traffic });

describe("simulator store", () => {
  beforeEach(() => void vi.useFakeTimers());

  it("undoes and redoes an edit", () => {
    const store = make();
    store.getState().edit((d) => patchPart(d, "app", { instances: 5 }));
    store.getState().undo();
    expect(store.getState().design).toBe(design);
    store.getState().redo();
    expect(store.getState().design.parts.find((p) => p.id === "app")?.config.instances).toBe(5);
  });

  it("treats one slider drag as a single undo step", () => {
    const store = make();
    for (let i = 2; i < 9; i++) store.getState().edit((d) => patchPart(d, "app", { instances: i }), "app.instances");
    store.getState().undo();
    expect(store.getState().design).toBe(design);
    vi.advanceTimersByTime(5000);
  });

  it("drops a selection when its part is undone away or removed", () => {
    const store = make();
    store.getState().select({ type: "part", id: "db" });
    store.getState().remove("db");
    expect(store.getState().selection).toBeNull();
    expect(store.getState().design.links).toHaveLength(2);
    store.getState().advance(1);
    expect(store.getState().metrics?.parts.db).toBeUndefined();
  });

  it("plays scheduled events at their time, and again after a restart", () => {
    const store = createSimulator({ design, traffic, schedule: [{ at: 3, event: { type: "bots", botRps: 900 } }] });
    store.getState().advance(2);
    expect(store.getState().metrics?.bots.offered).toBe(0);
    store.getState().advance(2);
    expect(store.getState().metrics?.bots.offered).toBe(900);
    store.getState().restart();
    store.getState().advance(1);
    expect(store.getState().metrics?.bots.offered).toBe(0);
  });
});

describe("saved files", () => {
  const saved = () => JSON.parse(serialise({ design, traffic }));
  const change = (mutate: (file: ReturnType<typeof saved>) => void) => {
    const file = saved();
    mutate(file);
    return parseFile(JSON.stringify(file));
  };

  it("reads back exactly what was saved", () => {
    expect(parseFile(serialise({ design, traffic }))).toEqual({ ok: true, value: { design, traffic } });
  });

  it.each<[string, (file: ReturnType<typeof saved>) => void]>([
    ["another version", (f) => (f.version = 99)],
    ["an unknown top-level field", (f) => (f.extra = 1)],
    ["an unknown part field", (f) => (f.design.parts[0].html = "<b>")],
    ["an unknown setting", (f) => (f.design.parts[0].config.evil = 1)],
    ["a missing setting", (f) => delete f.design.parts[0].config.zones],
    ["a setting out of range", (f) => (f.design.parts[2].config.instances = 1e12)],
    ["text where a number belongs", (f) => (f.design.parts[2].config.latency = "9")],
    ["an unknown service", (f) => (f.design.parts[2].service = "nope")],
    ["a service with the wrong kind", (f) => (f.design.parts[2].kind = "database")],
    ["duplicate ids", (f) => f.design.parts.push({ ...f.design.parts[1] })],
    ["an id that shadows a built-in", (f) => (f.design.parts[2].id = "constructor")],
    ["a link to nowhere", (f) => (f.design.links[0].target = "ghost")],
    ["a loop", (f) => f.design.links.push({ id: "app-lb", source: "app", target: "lb", weight: 1, carries: "all" })],
    ["negative traffic", (f) => (f.traffic.usersRps = -1)],
    ["too many parts", (f) => (f.design.parts = Array.from({ length: 500 }, () => f.design.parts[0]))],
  ])("rejects %s", (_name, mutate) => {
    const result = change(mutate);
    expect(result.ok).toBe(false);
  });

  it("rejects text that is not JSON, and huge files", () => {
    expect(parseFile("{oops").ok).toBe(false);
    expect(parseFile(" ".repeat(MAX_FILE_BYTES + 1)).ok).toBe(false);
    expect(parseFile("null").ok).toBe(false);
  });
});
