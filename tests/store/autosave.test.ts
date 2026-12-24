import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { build } from "@/design/build";
import { patchPart } from "@/design/edits";
import { autosave } from "@/store/autosave";
import { parseFile } from "@/store/files";
import { parseProgress, serialiseProgress } from "@/store/lesson-progress";
import { createSimulator } from "@/store/simulator";

const design = build({ u: "users", app: "ec2" }, "u > app");
const traffic = { usersRps: 200, botRps: 0 };
const servers = (count: number) => (d: typeof design) => patchPart(d, "app", { instances: count });

describe("autosave", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setup() {
    const store = createSimulator({ design, traffic });
    const saved: string[] = [];
    const saver = autosave(store, (text) => saved.push(text));
    const savedServers = () => {
      const result = parseFile(saved.at(-1) ?? "");
      return result.ok ? result.value.design.parts[1].config.instances : null;
    };
    return { store, saved, saver, savedServers };
  }

  it("saves a change that was made just before leaving", () => {
    const { store, saver, savedServers } = setup();
    store.getState().edit(servers(9));
    saver.stop();
    expect(savedServers()).toBe(9);
  });
  it("saves once after a burst of changes, and not at all without one", () => {
    const { store, saved, saver, savedServers } = setup();
    for (let i = 2; i < 8; i++) store.getState().edit(servers(i));
    vi.advanceTimersByTime(5000);
    expect(savedServers()).toBe(7);
    store.getState().advance(2);
    saver.stop();
    expect(saved).toHaveLength(1);
  });
  it("saves nothing after it was stopped", () => {
    const { store, saved, saver } = setup();
    saver.stop();
    store.getState().edit(servers(3));
    vi.advanceTimersByTime(5000);
    expect(saved).toHaveLength(0);
  });
});

describe("restart", () => {
  it("keeps the traffic chosen with the sliders", () => {
    const store = createSimulator({ design, traffic });
    store.getState().setTraffic({ usersRps: 50_000 });
    expect(store.getState().sim.traffic.usersRps).toBe(50_000);
    store.getState().restart();
    expect(store.getState().sim.traffic).toEqual({ usersRps: 50_000, botRps: 0 });
  });
  it("ends an attack, which is an event and not a setting", () => {
    const store = createSimulator({ design, traffic });
    store.getState().send({ type: "bots", botRps: 900 });
    store.getState().setTraffic({ usersRps: 300 });
    store.getState().restart();
    expect(store.getState().sim.traffic).toEqual({ usersRps: 300, botRps: 0 });
  });
  it("can go back to given traffic", () => {
    const store = createSimulator({ design, traffic });
    store.getState().setTraffic({ usersRps: 300 });
    store.getState().restart(traffic);
    expect(store.getState().sim.traffic).toEqual(traffic);
  });
});

describe("lesson progress", () => {
  it("reads back the stage and the board", () => {
    expect(parseProgress(serialiseProgress({ stage: 3, design, traffic }), 7)).toEqual({ stage: 3, design, traffic });
  });
  it.each(["", "null", "{}", "[]", '{"stage":3}', '{"stage":"3","file":"x"}'])("ignores damaged progress: %s", (text) => {
    expect(parseProgress(text, 7)).toBeNull();
  });
  it.each([-1, 7, 1.5])("ignores a stage that does not exist: %s", (stage) => {
    expect(parseProgress(serialiseProgress({ stage, design, traffic }), 7)).toBeNull();
  });
});
