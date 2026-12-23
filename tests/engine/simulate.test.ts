import { describe, expect, it } from "vitest";
import { wouldCreateLoop } from "@/engine/graph";
import { design, last, run } from "./helpers";

const readsOnly = { writeShare: 0, mediaShare: 0 };
const server = { capacity: 100, latency: 20 };

describe("load and overload", () => {
  it("doubling servers behind a load balancer halves the load", () => {
    const make = (instances: number) =>
      design({ u: ["client", readsOnly], lb: ["balancer"], app: ["service", { ...server, instances }] }, "u>lb", "lb>app");
    const two = last(run(make(2), { usersRps: 100 }, 5)).parts.app.load;
    const four = last(run(make(4), { usersRps: 100 }, 5)).parts.app.load;
    expect(two).toBeCloseTo(0.5);
    expect(four).toBeCloseTo(0.25);
  });

  it("uses only one server when nothing spreads the traffic", () => {
    const d = design({ u: ["client", readsOnly], app: ["service", { ...server, instances: 3 }] }, "u>app");
    expect(last(run(d, { usersRps: 100 }, 5)).parts.app.load).toBeCloseTo(1);
  });

  it("drops requests and slows down when overloaded", () => {
    const d = design({ u: ["client", readsOnly], app: ["service", server] }, "u>app");
    const calm = last(run(d, { usersRps: 30 }, 5));
    const busy = last(run(d, { usersRps: 200 }, 5));
    expect(calm.successRate).toBeCloseTo(1);
    expect(busy.successRate).toBeLessThan(0.51);
    expect(busy.latency).toBeGreaterThan(calm.latency * 5);
    expect(busy.bottleneck).toBe("app");
  });

  it("accounts for every user request", () => {
    const d = design(
      { u: ["client"], w: ["shield", { strictness: 1 }], lb: ["balancer"], app: ["service", server], db: ["database", { capacity: 40 }] },
      "u>w", "w>lb", "lb>app", "app>db",
    );
    for (const m of run(d, { usersRps: 300, botRps: 500 }, 20)) {
      const { offered, served, failed, blocked } = m.users;
      expect(served + failed + blocked).toBeCloseTo(offered, 6);
      expect(Math.min(served, failed, blocked)).toBeGreaterThanOrEqual(0);
    }
  });

  it("fails everything when users are not connected to anything", () => {
    expect(last(run(design({ u: ["client"] }), { usersRps: 10 }, 2)).successRate).toBe(0);
  });
});

describe("caching", () => {
  const cached = (config = {}) =>
    design(
      { u: ["client", readsOnly], app: ["service", { capacity: 5000 }], cache: ["cache", { hitRate: 0.9, ...config }], db: ["database", { capacity: 200 }] },
      "u>app", "app>cache", "app>db",
    );

  it("a 90% hit rate cuts database reads by 90%", () => {
    expect(last(run(cached(), { usersRps: 1000 }, 5)).parts.db.arriving.read).toBeCloseTo(100);
  });

  it("losing the cache overloads the database", () => {
    const m = last(run(cached(), { usersRps: 1000 }, 20, [{ at: 5, event: { type: "fail", partId: "cache", count: 1 } }]));
    expect(m.parts.db.arriving.read).toBeCloseTo(1000);
    expect(m.parts.db.load).toBeGreaterThan(1);
    expect(m.successRate).toBeLessThan(0.5);
  });

  it("a repaired cache starts cold and warms up", () => {
    const h = run(cached(), { usersRps: 1000 }, 80, [
      { at: 5, event: { type: "fail", partId: "cache", count: 1 } },
      { at: 10, event: { type: "repair", partId: "cache" } },
    ]);
    expect(h[24].parts.cache.hitRate).toBeLessThan(0.5);
    expect(last(h).parts.cache.hitRate).toBeCloseTo(0.9);
  });

  it("a cache drawn in front of the database passes misses and writes through", () => {
    const d = design(
      { u: ["client", { writeShare: 0.5, mediaShare: 0 }], app: ["service", { capacity: 5000 }], cache: ["cache", { hitRate: 0.8 }], db: ["database"] },
      "u>app", "app>cache", "cache>db",
    );
    const db = last(run(d, { usersRps: 100 }, 5)).parts.db.arriving;
    expect(db.read).toBeCloseTo(10);
    expect(db.write).toBeCloseTo(50);
  });

  it("a CDN answers media before it reaches the origin", () => {
    const d = design(
      { u: ["client", { writeShare: 0, mediaShare: 1 }], cdn: ["cdn", { hitRate: 0.95 }], s3: ["storage"] },
      "u>cdn", "cdn>s3",
    );
    expect(last(run(d, { usersRps: 1000 }, 5)).parts.s3.arriving.media).toBeCloseTo(50);
  });
});

describe("databases", () => {
  const make = (config: object, writeShare: number) =>
    design({ u: ["client", { writeShare, mediaShare: 0 }], app: ["service", { capacity: 1e5 }], db: ["database", { capacity: 1000, ...config }] }, "u>app", "app>db");
  const load = (config: object, writeShare: number) => last(run(make(config, writeShare), { usersRps: 300 }, 5)).parts.db.load;

  it("replicas relieve reads but not writes", () => {
    expect(load({ replicas: 2 }, 0)).toBeCloseTo(load({}, 0) / 3);
    expect(load({ replicas: 2 }, 1)).toBeCloseTo(load({}, 1));
  });

  it("shards relieve writes unless one key is hot", () => {
    expect(load({ shards: 4 }, 1)).toBeCloseTo(load({}, 1) / 4);
    expect(load({ shards: 4, hotKey: 0.8 }, 1)).toBeGreaterThan(load({ shards: 4 }, 1) * 3);
  });

  it("promotes a replica after the primary dies", () => {
    const h = run(make({ replicas: 1 }, 1), { usersRps: 50 }, 60, [{ at: 5, event: { type: "fail", partId: "db", count: 1 } }]);
    expect(h[16].successRate).toBeLessThan(0.1);
    expect(last(h).successRate).toBeCloseTo(1);
  });
});

describe("queues and streams", () => {
  const pipeline = (kind: "queue" | "stream", config = {}, workers = 1) =>
    design(
      { u: ["client", { writeShare: 1, mediaShare: 0 }], app: ["service", { capacity: 5000 }], q: [kind, config], w: ["worker", { capacity: 50, instances: workers }] },
      "u>app", "app>q", "q>w",
    );

  it("grows and drains a backlog at the consumer's speed without failing users", () => {
    const h = run(pipeline("queue"), { usersRps: 100 }, 20, [{ at: 10, event: { type: "traffic", usersRps: 0 } }]);
    expect(h[19].backlog).toBeCloseTo(500, -1);
    expect(h[19].successRate).toBeCloseTo(1);
    expect(last(h).backlog).toBeCloseTo(0, -1);
  });

  it("limits stream consumers to the number of partitions", () => {
    const few = last(run(pipeline("stream", { partitions: 2 }, 8), { usersRps: 300 }, 10));
    const many = last(run(pipeline("stream", { partitions: 8 }, 8), { usersRps: 300 }, 10));
    expect(few.backlog).toBeGreaterThan(1500);
    expect(many.backlog).toBeCloseTo(0);
  });

  it("gives each stream consumer its own copy, but queue consumers share", () => {
    const fan = (kind: "queue" | "stream") =>
      design(
        { u: ["client", { writeShare: 1, mediaShare: 0 }], q: [kind], a: ["worker", { capacity: 500 }], b: ["worker", { capacity: 500 }] },
        "u>q", "q>a", "q>b",
      );
    expect(last(run(fan("queue"), { usersRps: 100 }, 5)).parts.a.handled).toBeCloseTo(50);
    expect(last(run(fan("stream"), { usersRps: 100 }, 5)).parts.a.handled).toBeCloseTo(100);
  });
});

describe("scaling, bots and failure", () => {
  it("auto scaling adds servers only after the start-up delay", () => {
    const d = design(
      { u: ["client", readsOnly], lb: ["balancer"], app: ["service", { ...server, autoScale: true, maxInstances: 10, bootSeconds: 30 }] },
      "u>lb", "lb>app",
    );
    const h = run(d, { usersRps: 300 }, 90);
    expect(h[50].parts.app.healthyInstances).toBe(1);
    expect(h[50].parts.app.startingInstances).toBeGreaterThan(0);
    expect(last(h).parts.app.healthyInstances).toBeGreaterThanOrEqual(4);
    expect(last(h).successRate).toBeCloseTo(1);
  });

  it("a firewall stops most bots, and too strict a rule hits real users", () => {
    const make = (strictness: number) =>
      design({ u: ["client", readsOnly], w: ["shield", { strictness }], app: ["service", { capacity: 5000 }] }, "u>w", "w>app");
    const sensible = last(run(make(0.6), { usersRps: 100, botRps: 1000 }, 5));
    const harsh = last(run(make(1), { usersRps: 100, botRps: 1000 }, 5));
    expect(sensible.parts.app.arriving.bot).toBeLessThan(300);
    expect(sensible.users.blocked).toBe(0);
    expect(harsh.users.blocked).toBeGreaterThan(0);
  });

  it("losing a zone only kills designs that live in one zone", () => {
    const make = (zones: number) =>
      design({ u: ["client", readsOnly], lb: ["balancer"], app: ["service", { ...server, instances: 4, zones }] }, "u>lb", "lb>app");
    const events = [{ at: 5, event: { type: "zone", down: true } as const }];
    expect(last(run(make(1), { usersRps: 100 }, 20, events)).successRate).toBe(0);
    expect(last(run(make(2), { usersRps: 100 }, 20, events)).successRate).toBeCloseTo(1);
  });

  it("health checks move traffic away from a dead target after a delay", () => {
    const d = design(
      { u: ["client", readsOnly], lb: ["balancer"], a: ["service", server], b: ["service", server] },
      "u>lb", "lb>a", "lb>b",
    );
    const h = run(d, { usersRps: 40 }, 40, [{ at: 5, event: { type: "fail", partId: "a", count: 1 } }]);
    expect(h[12].successRate).toBeCloseTo(0.5, 1);
    expect(last(h).successRate).toBeCloseTo(1);
  });

  it("retries keep a system down after a spike; a circuit breaker lets it recover", () => {
    const make = (breaker: boolean) =>
      design(
        { u: ["client", readsOnly], app: ["service", { capacity: 1e5, retries: 3, breaker }], db: ["database", { capacity: 1000 }] },
        "u>app", "app>db",
      );
    const spike = [{ at: 10, event: { type: "spike", multiplier: 3, seconds: 10 } as const }];
    expect(last(run(make(false), { usersRps: 850 }, 120, spike)).successRate).toBeLessThan(0.9);
    expect(last(run(make(true), { usersRps: 850 }, 120, spike)).successRate).toBeGreaterThan(0.98);
  });

  it("repeats exactly for the same inputs", () => {
    const d = design({ u: ["client"], app: ["service", server] }, "u>app");
    expect(run(d, { usersRps: 90 }, 10)).toEqual(run(d, { usersRps: 90 }, 10));
  });
});

describe("front door services", () => {
  it("do not run out at the most traffic the slider allows", () => {
    const d = design({ u: ["client", { mediaShare: 1, writeShare: 0 }], w: ["shield"], cdn: ["cdn"], files: ["storage"] }, "u>w", "w>cdn", "cdn>files");
    expect(last(run(d, { usersRps: 50_000_000 }, 5)).successRate).toBeGreaterThan(0.99);
  });
});

describe("losing a database's primary", () => {
  const d = design({ u: ["client", { writeShare: 0.1, mediaShare: 0 }], app: ["service"], db: ["database", { replicas: 1 }] }, "u>app", "app>db");
  const h = run(d, { usersRps: 100 }, 40, [{ at: 5, event: { type: "fail", partId: "db", count: 1 } }]);
  it("reports that nothing can be written until a replica takes over", () => {
    expect(h[20].parts.db).toMatchObject({ up: true, primaryLost: true, readOnly: true });
    expect(last(h).parts.db).toMatchObject({ up: true, primaryLost: true, readOnly: false });
  });
});

describe("servers without a load balancer", () => {
  const direct = design({ u: ["client", readsOnly], app: ["service", { instances: 4 }] }, "u>app");

  it("counts running servers that nobody can reach as idle", () => {
    expect(last(run(direct, { usersRps: 10 }, 2)).parts.app).toMatchObject({ healthyInstances: 1, idleInstances: 3 });
  });

  it("goes down with the one server people know, while the others keep running", () => {
    const h = run(direct, { usersRps: 10 }, 5, [{ at: 1, event: { type: "fail", partId: "app", count: 1 } }]);
    expect(last(h).parts.app).toMatchObject({ up: false, healthyInstances: 0, idleInstances: 3 });
  });

  it("has nothing left running when the region is lost", () => {
    const h = run(direct, { usersRps: 10 }, 5, [{ at: 1, event: { type: "region", down: true } }]);
    expect(last(h).parts.app).toMatchObject({ up: false, idleInstances: 0 });
  });
});

describe("routing", () => {
  it("honours links that carry only one kind of traffic", () => {
    const d = design(
      { u: ["client", { writeShare: 0.25, mediaShare: 0 }], g: ["gateway"], cmd: ["service"], qry: ["service"] },
      "u>g", "g>cmd:write", "g>qry:read",
    );
    const { parts } = last(run(d, { usersRps: 100 }, 5));
    expect(parts.cmd.arriving).toMatchObject({ read: 0, write: 25 });
    expect(parts.qry.arriving).toMatchObject({ read: 75, write: 0 });
  });

  it("does not send one service's requests to a different service when it dies", () => {
    const d = design({ u: ["client", readsOnly], g: ["gateway"], a: ["service"], b: ["service"] }, "u>g", "g>a", "g>b");
    const h = run(d, { usersRps: 100 }, 40, [{ at: 5, event: { type: "fail", partId: "a", count: 1 } }]);
    expect(last(h).successRate).toBeCloseTo(0.5);
  });

  it("detects links that would form a loop", () => {
    const d = design({ a: ["service"], b: ["service"], c: ["service"] }, "a>b", "b>c");
    expect(wouldCreateLoop(d, "c", "a")).toBe(true);
    expect(wouldCreateLoop(d, "a", "a")).toBe(true);
    expect(wouldCreateLoop(d, "a", "c")).toBe(false);
  });
});
