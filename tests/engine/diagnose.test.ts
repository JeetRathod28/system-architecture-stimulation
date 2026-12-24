import { describe, expect, it } from "vitest";
import { build } from "@/design/build";
import { applyEdits, linkProblem } from "@/design/edits";
import { diagnose, type Finding } from "@/engine/diagnose";
import type { Design, SimEvent, Traffic } from "@/engine/types";
import { design, last, run } from "./helpers";

const nameOf = (part: { service: string }) => part.service;
const reads = { writeShare: 0, mediaShare: 0 };
const writes = { writeShare: 1, mediaShare: 0 };

function check(design: Design, traffic: Partial<Traffic>, events: { at: number; event: SimEvent }[] = []) {
  const metrics = last(run(design, traffic, 30, events));
  return { metrics, findings: diagnose(design, metrics, nameOf) };
}

/** Each case: a broken design, the finding it must raise, and proof that the first fix helps. */
const cases: { name: string; design: Design; traffic: Partial<Traffic>; finding: string; fix: string }[] = [
  { name: "an overloaded server", design: build({ u: ["users", reads], app: "ec2" }, "u > app"), traffic: { usersRps: 1500 }, finding: "servers-app", fix: "load balancer" },
  { name: "servers without a load balancer", design: build({ u: ["users", reads], app: ["ec2", { instances: 4 }] }, "u > app"), traffic: { usersRps: 1000 }, finding: "balance-app", fix: "load balancer" },
  { name: "too many reads", design: build({ u: ["users", reads], app: ["ec2", { capacity: 1e6 }], db: "rds" }, "u > app > db"), traffic: { usersRps: 4000 }, finding: "database-db", fix: "cache" },
  { name: "too many reads, solved by replicas", design: build({ u: ["users", reads], app: ["ec2", { capacity: 1e6 }], db: "rds" }, "u > app > db"), traffic: { usersRps: 4000 }, finding: "database-db", fix: "replica" },
  { name: "too many writes", design: build({ u: ["users", writes], app: ["ec2", { capacity: 1e6 }], db: "rds" }, "u > app > db"), traffic: { usersRps: 1500 }, finding: "database-db", fix: "shards" },
  { name: "a write burst, solved by a queue", design: build({ u: ["users", writes], app: ["ec2", { capacity: 1e6 }], db: "rds" }, "u > app > db"), traffic: { usersRps: 1500 }, finding: "database-db", fix: "queue" },
  { name: "bots", design: build({ u: ["users", reads], app: "ec2" }, "u > app"), traffic: { usersRps: 250, botRps: 800 }, finding: "bots-u", fix: "firewall" },
  { name: "servers sending files", design: build({ u: ["users", { writeShare: 0, mediaShare: 0.8 }], app: "ec2" }, "u > app"), traffic: { usersRps: 300 }, finding: "media-app", fix: "CDN" },
  { name: "events lost by a busy listener", design: build({ u: ["users", writes], t: "sns", w: "workers" }, "u > t > w"), traffic: { usersRps: 300 }, finding: "dropped-t", fix: "queue" },
];

describe("diagnosis", () => {
  it.each(cases)("spots $name, and the fix works", ({ design, traffic, finding, fix }) => {
    const before = check(design, traffic);
    const found = before.findings.find((item) => item.id === finding);
    expect(found, before.findings.map((item) => item.id).join()).toBeDefined();
    const chosen = found!.fixes.find((item) => item.label.includes(fix));
    expect(chosen, found!.fixes.map((item) => item.label).join()).toBeDefined();
    const after = check(applyEdits(design, chosen!.edits), traffic);
    expect(after.findings.find((item) => item.id === finding)).toBeUndefined();
    expect(after.metrics.successRate).toBeGreaterThanOrEqual(before.metrics.successRate);
  });

  it("clears a stream backlog by raising partitions and consumers together", () => {
    const design = build({ u: ["users", writes], k: ["msk", { partitions: 2 }], w: ["workers", { instances: 4 }] }, "u > k > w");
    const { findings } = check(design, { usersRps: 500 });
    const found = findings.find((item) => item.id === "backlog-k")!;
    expect(found.why).toContain("2 partitions");
    expect(check(applyEdits(design, found.fixes[0].edits), { usersRps: 500 }).metrics.backlog).toBeCloseTo(0);
  });

  it("says that a standby is taking over, instead of claiming that no copy is left", () => {
    const twoZones = build({ u: ["users", reads], lb: "elb", app: ["ec2", { capacity: 1e6, instances: 2, zones: 2 }], db: ["rds", { zones: 2 }] }, "u > lb > app > db");
    const down = check(twoZones, { usersRps: 500 }, [{ at: 20, event: { type: "zone", down: true } }]).findings.find((finding) => finding.id === "down-db")!;
    expect(down.evidence).toContain("standby");
    expect(down.fixes.map((fix) => fix.label).join()).not.toContain("2 zones");
  });
  it("offers a repair when a part is down", () => {
    const design = build({ u: ["users", reads], app: "ec2" }, "u > app");
    const crash: { at: number; event: SimEvent }[] = [{ at: 2, event: { type: "fail", partId: "app", count: 1 } }];
    const { findings } = check(design, { usersRps: 100 }, crash);
    expect(findings[0].id).toBe("down-app");
    const repair = findings[0].fixes[0].events!.map((event) => ({ at: 10, event }));
    expect(check(design, { usersRps: 100 }, [...crash, ...repair]).metrics.successRate).toBeGreaterThan(0.99);
  });

  it("has nothing serious to say about a healthy design", () => {
    const design = build({ u: ["users", reads], lb: "elb", app: ["ec2", { instances: 4, zones: 2 }], db: ["rds", { zones: 2 }] }, "u > lb > app > db");
    expect(check(design, { usersRps: 800 }).findings.filter((item) => item.severity !== "tip")).toEqual([]);
  });
});

describe("connecting parts", () => {
  const design = build({ u: "users", a: "ec2", b: "ec2", db: "rds" }, "u > a > b > db");
  it.each([["b", "a", "circle"], ["a", "u", "users"], ["db", "a", "Databases"], ["a", "b", "already"]])("refuses %s to %s with a reason", (from, to, reason) => {
    expect(linkProblem(design, from, to)).toContain(reason);
  });
  it("allows a sensible link", () => expect(linkProblem(design, "a", "db")).toBeNull());
});

describe("fixes that must not cause new trouble", () => {
  const settle = (d: Design, usersRps: number) => diagnose(d, last(run(d, { usersRps }, 5)), (part) => part.service);
  const fixNamed = (findings: Finding[], id: string, label: RegExp) => findings.find((item) => item.id === id)!.fixes.find((fix) => label.test(fix.label))!;

  it("adds a load balancer when it spreads a lone server over two zones", () => {
    const d = design({ users: ["client"], app: ["service"] }, "users>app");
    const after = applyEdits(d, fixNamed(settle(d, 100), "single-app", /2 zones/).edits);
    expect(settle(after, 100).filter((item) => item.severity === "critical")).toEqual([]);
  });

  it("raises the minimum when servers scale automatically", () => {
    const d = design({ users: ["client"], lb: ["balancer"], app: ["service", { autoScale: true, minInstances: 2 }] }, "users>lb", "lb>app");
    const fix = fixNamed(settle(d, 3000), "servers-app", /^Run/);
    const app = applyEdits(d, fix.edits).parts.find((part) => part.id === "app")!;
    expect(app.config.minInstances).toBeGreaterThan(5);
  });

  it("explains a failover", () => {
    const d = design({ users: ["client"], app: ["service"], db: ["database", { replicas: 1 }] }, "users>app", "app>db");
    const metrics = last(run(d, { usersRps: 100 }, 10, [{ at: 5, event: { type: "fail", partId: "db", count: 1 } }]));
    expect(diagnose(d, metrics, (part) => part.service).map((item) => item.id)).toContain("failover-db");
  });
});

it("offers a repair that works after a zone is lost", () => {
  const d = design({ users: ["client"], lb: ["balancer"], app: ["service", { instances: 2, zones: 2 }], db: ["database", { replicas: 1, zones: 2 }] }, "users>lb", "lb>app", "app>db");
  const events: { at: number; event: SimEvent }[] = [{ at: 5, event: { type: "zone", down: true } }];
  const broken = last(run(d, { usersRps: 100 }, 10, events));
  const fix = diagnose(d, broken, nameOf).find((item) => item.id === "failover-db")!.fixes[0];
  const repaired = last(run(d, { usersRps: 100 }, 14, [...events, ...fix.events!.map((event) => ({ at: 10, event }))]));
  expect(repaired.parts.db).toMatchObject({ readOnly: false, primaryLost: false });
});
