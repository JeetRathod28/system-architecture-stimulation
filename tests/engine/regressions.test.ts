import { describe, expect, it } from "vitest";
import { build } from "@/design/build";
import { applyEdits } from "@/design/edits";
import { diagnose } from "@/engine/diagnose";
import type { Design, SimEvent, Traffic } from "@/engine/types";
import { design, last, run } from "./helpers";

const reads = { writeShare: 0, mediaShare: 0 };
const writes = { writeShare: 1, mediaShare: 0 };
const crash = (at: number, partId = "app", count = 1): { at: number; event: SimEvent } => ({ at, event: { type: "fail", partId, count } });
const advise = (target: Design, traffic: Partial<Traffic>, seconds = 40) => {
  const metrics = last(run(target, traffic, seconds));
  return { metrics, findings: diagnose(target, metrics, (part) => part.service) };
};

describe("auto scaling replaces servers that crash", () => {
  const scaled = (config: object) =>
    design({ u: ["client", reads], lb: ["balancer"], app: ["service", { autoScale: true, bootSeconds: 60, maxInstances: 100, ...config }] }, "u>lb", "lb>app");

  it("brings a lone server back after the start-up delay, and keeps it back", () => {
    const h = run(scaled({}), { usersRps: 50 }, 300, [crash(5)]);
    expect(h[60].successRate).toBe(0);
    expect(h[60].parts.app.startingInstances).toBe(1);
    for (const m of h.filter(({ time }) => time > 70)) {
      expect(m.successRate).toBeCloseTo(1);
      expect(m.parts.app.totalInstances).toBe(1);
      expect(m.parts.app.healthyInstances).toBe(1);
    }
  });
  it("does not order extra servers for work the replacement will do", () => {
    const h = run(scaled({ minInstances: 4, instances: 4 }), { usersRps: 1000 }, 200, [crash(5)]);
    expect(Math.max(...h.map((m) => m.parts.app.totalInstances))).toBe(4);
    expect(last(h).parts.app.healthyInstances).toBe(4);
  });
  it("replaces every server when more are killed than exist", () => {
    const h = run(scaled({ minInstances: 3, instances: 3 }), { usersRps: 300 }, 90, [crash(5, "app", 9)]);
    expect(last(h).parts.app.healthyInstances).toBe(3);
  });
  it("forgets a replacement when the server is repaired by hand", () => {
    const h = run(scaled({ minInstances: 2, instances: 2 }), { usersRps: 100 }, 100, [crash(5), { at: 20, event: { type: "repair", partId: "app" } }, crash(50)]);
    expect(h[80 * 2].parts.app.healthyInstances).toBe(1);
  });
  it("leaves servers dead when auto scaling is off", () => {
    expect(last(run(scaled({ autoScale: false, instances: 2 }), { usersRps: 100 }, 200, [crash(5)])).parts.app.healthyInstances).toBe(1);
  });
});

describe("workers shared by several queues", () => {
  const shared = (config: object = {}) =>
    design({ u: ["client", writes], app: ["service", { capacity: 1e5 }], q: ["queue"], idle: ["queue"], w: ["worker", { capacity: 100, ...config }] }, "u>app", "app>q", "q>w", "idle>w");

  it("give their whole speed to the one queue that has work", () => {
    const m = last(run(shared(), { usersRps: 80 }, 60));
    expect(m.backlog).toBeLessThan(1);
    expect(m.parts.w.handled).toBeCloseTo(80);
  });
  it("are shared evenly when both queues are full, and never overloaded", () => {
    const d = design({ u: ["client", writes], app: ["service", { capacity: 1e5 }], a: ["queue"], b: ["queue"], w: ["worker", { capacity: 100 }] }, "u>app", "app>a", "app>b", "a>w", "b>w");
    const h = run(d, { usersRps: 200 }, 30);
    expect(Math.max(...h.map((m) => m.parts.w.load))).toBeLessThanOrEqual(1.0001);
    expect(last(h).links["a>w"].write).toBeCloseTo(50, 0);
    expect(last(h).links["b>w"].write).toBeCloseTo(50, 0);
  });
  it("give a queue what a stream with few partitions cannot use", () => {
    const d = design({ u: ["client", writes], app: ["service", { capacity: 1e5 }], s: ["stream", { partitions: 1 }], q: ["queue"], w: ["worker", { capacity: 100, instances: 10 }] }, "u>app", "app>s", "app>q", "s>w", "q>w");
    const m = last(run(d, { usersRps: 600 }, 60));
    expect(m.links["s>w"].write).toBeCloseTo(100);
    expect(m.links["q>w"].write).toBeCloseTo(600);
    expect(m.parts.q.backlog).toBeLessThan(1);
  });
  it("loses no messages when one queue is quiet and the other is flooded", () => {
    const d = design({ u: ["client", writes], v: ["client", { ...writes, trafficShare: 9 }], a: ["queue"], b: ["queue"], w: ["worker", { capacity: 100 }] }, "u>a", "v>b", "a>w", "b>w");
    const h = run(d, { usersRps: 200 }, 20);
    const m = last(h);
    expect(m.parts.a.backlog).toBeLessThan(25);
    expect(m.links["b>w"].write).toBeCloseTo(80, 0);
    const handled = h.reduce((sum, item) => sum + item.parts.w.handled * 0.5, 0);
    expect(handled + m.parts.a.backlog + m.parts.b.backlog).toBeCloseTo(200 * 20, 0);
  });
});

describe("the coach", () => {
  it("does not blame files when there are none", () => {
    const { findings } = advise(build({ u: ["users", writes], lb: "elb", a: ["ec2", { instances: 2 }], d: ["rds", { shards: 4 }] }, "u > lb > a > d"), { usersRps: 800 });
    expect(findings.filter((item) => item.id.startsWith("media"))).toEqual([]);
  });
  it.each<[string, Design, number, string]>([
    ["functions at their limit", build({ u: ["users", reads], g: "api-gateway", f: "lambda", d: ["dynamodb", { shards: 1000 }] }, "u > g > f > d"), 60_000, "f"],
    ["workers that are called directly", build({ u: ["users", writes], lb: "elb", a: ["ec2", { instances: 8 }], j: "workers" }, "u > lb > a > j"), 2000, "j"],
    ["a cache at its limit", build({ u: ["users", reads], lb: "elb", a: ["ec2", { instances: 400 }], c: "elasticache", d: ["dynamodb", { shards: 1000 }] }, "u > lb > a > c; a > d"), 100_000, "c"],
  ])("explains %s, and its first fix works", (_name, target, usersRps, partId) => {
    const { findings, metrics } = advise(target, { usersRps });
    const found = findings.find((item) => item.partId === partId && item.severity === "critical");
    expect(found?.fixes.length, findings.map((item) => item.id).join()).toBeGreaterThan(0);
    const after = advise(applyEdits(target, found!.fixes[0].edits), { usersRps });
    expect(after.findings.find((item) => item.id === found!.id)).toBeUndefined();
    expect(after.metrics.parts[partId].load).toBeLessThan(metrics.parts[partId].load);
    expect(after.metrics.successRate).toBeGreaterThanOrEqual(metrics.successRate);
  });
  it("offers a queue for slow work that is called directly, and it helps", () => {
    const target = build({ u: ["users", writes], lb: "elb", a: ["ec2", { instances: 8 }], j: "workers" }, "u > lb > a > j");
    const fix = advise(target, { usersRps: 2000 }).findings.find((item) => item.partId === "j")!.fixes.find((item) => item.label.includes("queue"))!;
    expect(advise(applyEdits(target, fix.edits), { usersRps: 2000 }).metrics.successRate).toBeCloseTo(1);
  });
  it("offers a fix when functions read a queue too slowly", () => {
    const target = build({ u: ["users", writes], a: ["ec2", { size: 8 }], q: "sqs", f: ["lambda", { maxInstances: 10 }] }, "u > a > q > f");
    const found = advise(target, { usersRps: 2000 }).findings.find((item) => item.id === "backlog-q")!;
    expect(advise(applyEdits(target, found.fixes[0].edits), { usersRps: 2000 }).metrics.backlog).toBeLessThan(50);
  });
  it("counts the work of every queue when it sizes shared workers", () => {
    const target = build({ u: ["users", writes], a: ["ec2", { size: 8 }], q: "sqs", p: "sqs", w: "workers" }, "u > a > q > w; a > p > w");
    const found = advise(target, { usersRps: 400 }).findings.find((item) => item.id === "backlog-q")!;
    expect(advise(applyEdits(target, found.fixes[0].edits), { usersRps: 400 }).metrics.backlog).toBeLessThan(50);
  });
  it("warns about every busy worker behind a topic, which holds nothing back", () => {
    const target = build({ u: ["users", writes], a: ["ec2", { size: 8 }], t: "sns", x: "workers", y: "workers" }, "u > a > t > x; t > y");
    const about = (usersRps: number, severity: string) => advise(target, { usersRps }).findings.filter((item) => item.id.startsWith("servers-") && item.severity === severity).map((item) => item.partId).sort();
    expect(about(95, "warning")).toEqual(["x", "y"]);
    expect(about(400, "critical")).toEqual(["x", "y"]);
  });
  it("calls a function that is down 'down', not full", () => {
    const target = build({ u: ["users", reads], c: "cloudfront", f: "lambda" }, "u > c > f");
    const m = last(run(target, { usersRps: 100 }, 20, [{ at: 2, event: { type: "region", down: true } }]));
    const ids = diagnose(target, m, (part) => part.service).map((item) => item.id);
    expect(ids).toContain("down-f");
    expect(ids).not.toContain("functions-f");
  });
  it("offers no fix that would change nothing", () => {
    const target = build({ u: ["users", writes], q: "sqs", f: ["lambda", { maxInstances: 100_000 }] }, "u > q > f");
    expect(advise(target, { usersRps: 5e6 }).findings.find((item) => item.id === "backlog-q")!.fixes).toEqual([]);
    const servers = build({ u: ["users", reads], lb: "elb", a: ["ec2", { instances: 10_000 }] }, "u > lb > a");
    for (const fix of advise(servers, { usersRps: 5e7 }).findings.find((item) => item.id === "servers-a")!.fixes) expect(applyEdits(servers, fix.edits), fix.label).not.toEqual(servers);
  });
  it("points at the broken database instead of the workers that wait for it", () => {
    const target = build({ u: ["users", writes], q: "sqs", w: ["workers", { instances: 5 }], d: "rds" }, "u > q > w > d");
    const m = last(run(target, { usersRps: 100 }, 40, [crash(2, "d")]));
    const found = diagnose(target, m, (part) => part.service).find((item) => item.id === "backlog-q")!;
    expect(found.why).toContain("rds is down");
    expect(found.fixes).toEqual([]);
  });
  it("still asks for more workers when only a part they can do without is down", () => {
    const target = build({ u: ["users", writes], a: ["ec2", { size: 8 }], q: "sqs", w: ["workers", { instances: 2 }], d: ["rds", { size: 8 }], c: "elasticache" }, "u > a > q > w > d; w > c");
    const m = last(run(target, { usersRps: 600 }, 60, [crash(2, "c")]));
    const found = diagnose(target, m, (part) => part.service).find((item) => item.id === "backlog-q")!;
    expect(found.why).not.toContain("down");
    expect(last(run(applyEdits(target, found.fixes[0].edits), { usersRps: 600 }, 60)).backlog).toBeLessThan(50);
  });
  it("offers a repair when the workers behind a queue are down", () => {
    const target = build({ u: ["users", writes], q: "sqs", w: "workers" }, "u > q > w");
    const lost = crash(2, "w");
    const m = last(run(target, { usersRps: 50 }, 40, [lost]));
    const found = diagnose(target, m, (part) => part.service).find((item) => item.id === "backlog-q")!;
    const repair = found.fixes[0].events!.map((event) => ({ at: 40, event }));
    expect(last(run(target, { usersRps: 50 }, 120, [lost, ...repair])).backlog).toBeLessThan(50);
  });
  it("never stays silent while requests fail", () => {
    const failing = build({ u: ["users", reads], a: "ec2", f: "lambda" }, "u > a > f");
    const m = last(run(failing, { usersRps: 100 }, 5));
    const quiet = { ...m, successRate: 0.5, users: { ...m.users, served: 50, failed: 50 } };
    expect(diagnose(failing, quiet, (part) => part.service).filter((item) => item.severity === "critical")).toHaveLength(1);
  });
});
