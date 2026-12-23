import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assignPartitions, chooseServer, moduloOwner, replay, requestKey, ringOwner, type CacheEntry } from "@/components/demos/concept-logic";
import { ARCHITECTURES } from "@/content/architectures";
import { DEMOS } from "@/content/demos";
import { answerBox, nextQuestion, type Boxes } from "@/content/quiz";
import { LEARNABLE, SERVICES } from "@/content/services";

import { parseFile, serialise } from "@/store/files";
import { last, run } from "../engine/helpers";


describe("services", () => {
  it.each(SERVICES)("$id has its logos", ({ aws, open }) => {
    for (const { icon } of [aws, open]) if (icon) expect(existsSync(path.join("public", icon)), icon).toBe(true);
  });
  it.each(LEARNABLE)("$id is fully explained and has a demo", ({ id, lore }) => {
    for (const text of [lore.tagline, lore.solves, lore.analogy, lore.mistake, ...lore.how, ...lore.useWhen, ...lore.avoidWhen]) expect(text.trim().length).toBeGreaterThan(5);
    expect(lore.how).toHaveLength(3);
    expect(DEMOS[id]).toBeDefined();
  });
});

describe("service demos show a clear difference", () => {
  const simulated = Object.entries(DEMOS).flatMap(([id, demo]) => (demo.type === "simulation" ? [{ id, demo }] : []));
  it.each(simulated)("$id", ({ id, demo }) => {
    const seconds = 60;
    const bad = run(demo.without.design, demo.traffic, seconds, demo.schedule);
    const good = run(demo.with.design, demo.traffic, seconds, demo.schedule);
    const success = (h: typeof bad) => h.reduce((sum, m) => sum + m.successRate, 0) / h.length;
    const better = success(good) - success(bad) > 0.1 || last(bad).backlog - last(good).backlog > 1000;
    expect(better, `${id}: ${success(bad)} to ${success(good)}`).toBe(true);
    expect(demo.with.design.parts.some((part) => part.service === id) || id === "auto-scaling").toBe(true);
  });
});

describe.each(ARCHITECTURES)("architecture: $id", ({ design, traffic, tour, experiments }) => {
  it("is healthy at normal traffic, without a growing backlog", () => {
    const history = run(design, traffic, 60);
    const end = last(history);
    const loads = Object.entries(end.parts).filter(([, m]) => m.load > 0.9).map(([id, m]) => `${id} ${m.load.toFixed(2)}`);
    expect(loads).toEqual([]);
    expect(end.successRate).toBeGreaterThan(0.99);
    expect(end.backlog).toBeLessThan(1000);
  });
  it("sends traffic through every part", () => {
    const { parts } = last(run(design, traffic, 10));
    expect(Object.entries(parts).filter(([, m]) => m.handled === 0).map(([id]) => id)).toEqual([]);
  });
  it("has a tour and experiments that point at real parts", () => {
    const ids = design.parts.map((part) => part.id);
    for (const stop of tour) expect(ids).toContain(stop.part);
    for (const event of experiments.flatMap((experiment) => experiment.events)) if ("partId" in event) expect(ids).toContain(event.partId);
  });
  it("survives being saved and opened again", () => {
    expect(parseFile(serialise({ design, traffic }))).toEqual({ ok: true, value: { design, traffic } });
  });
});

describe("quiz", () => {
  const steps = (values: number[]) => { let i = 0; return () => values[i++ % values.length]; };
  it("asks about the least-known services and always offers the answer", () => {
    const boxes: Boxes = Object.fromEntries(LEARNABLE.map((service) => [service.id, 2]));
    boxes.kms = 0;
    const question = nextQuestion(boxes, [], steps([0.3, 0.7, 0.1]));
    expect(question.serviceId).toBe("kms");
    expect(question.options).toContain("kms");
    expect(new Set(question.options).size).toBe(4);
    expect(nextQuestion(boxes, ["kms"], steps([0.3])).serviceId).not.toBe("kms");
  });
  it("sends a missed service back to the start", () => {
    expect(answerBox({ s3: 2 }, "s3", true).s3).toBe(3);
    expect(answerBox({ s3: 2 }, "s3", false).s3).toBe(0);
  });
});

describe("concept rules", () => {
  const keys = Array.from({ length: 200 }, (_, i) => `user-${i}`);
  it("consistent hashing moves far fewer keys than modulo when a server joins", () => {
    const before = ["A", "B", "C", "D"];
    const after = [...before, "E"];
    const moved = (owner: typeof ringOwner) => keys.filter((key) => owner(key, before) !== owner(key, after)).length;
    expect(moved(ringOwner)).toBeLessThan(moved(moduloOwner) / 2);
    for (const key of keys) if (ringOwner(key, before) !== ringOwner(key, after)) expect(ringOwner(key, after)).toBe("E");
  });
  it("each eviction rule removes a different entry", () => {
    const entries: CacheEntry[] = [{ key: "a", uses: 5, lastUsed: 9, addedAt: 1 }, { key: "b", uses: 4, lastUsed: 2, addedAt: 3 }, { key: "c", uses: 1, lastUsed: 8, addedAt: 4 }];
    expect(requestKey(entries, "z", 10, 3, "FIFO").evicted).toBe("a");
    expect(requestKey(entries, "z", 10, 3, "LRU").evicted).toBe("b");
    expect(requestKey(entries, "z", 10, 3, "LFU").evicted).toBe("c");
    expect(requestKey(entries, "a", 10, 3, "LRU").hit).toBe(true);
  });
  it("leaves extra consumers without a partition", () => {
    expect(assignPartitions(3, 2)).toEqual([0, 1, 0]);
    expect(new Set(assignPartitions(3, 5)).size).toBe(3);
  });
  it("balances by turn, by load or by visitor", () => {
    expect(chooseServer("round-robin", [9, 0, 0], 3, 0)).toBe(0);
    expect(chooseServer("least-busy", [9, 4, 1], 3, 0)).toBe(2);
    expect(chooseServer("ip-hash", [9, 4, 1], 3, 7)).toBe(1);
  });
  it("replays events into a balance, with corrected rules too", () => {
    const events = [{ type: "opened" }, { type: "deposited", amount: 100 }, { type: "withdrew", amount: 30 }, { type: "fee", amount: 5 }] as const;
    expect(replay([...events])).toBe(65);
    expect(replay([...events], true)).toBe(70);
  });
});

