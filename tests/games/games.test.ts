import { describe, expect, it } from "vitest";
import { findLesson } from "@/content/lessons";
import { withNames } from "@/content/naming";
import { autopilot, balancerStars, emptyLines, isDown, makeRound, playAll, ROOM, send, TURNS } from "@/games/balancer";
import { cacheStars, makeCacheRound, perfectHits, policyHits, request, SLOTS } from "@/games/cache";
import { applyCure, CASES, caseScore, caseStars, evidenceFor, openCase, shuffled } from "@/games/cases";
import { createSurvival, SHOP, START_COINS, survivalStars, WAVE_SECONDS, WAVES } from "@/games/survival";
import type { CacheEntry } from "@/components/demos/concept-logic";

/** A small repeatable source of chance. */
function seeded(seed: number): () => number {
  let state = seed + 1;
  return () => {
    state = (Math.imul(state, 48271) >>> 0) % 2147483647;
    return state / 2147483647;
  };
}

function playWave({ sim, game }: ReturnType<typeof createSurvival>) {
  game.getState().start();
  for (let t = 0; t < WAVE_SECONDS && game.getState().phase === "wave"; t += 0.5) sim.getState().advance(0.5);
}

/** Bought before each wave. */
const GOOD_PLAN = [[], ["balancer", "server"], ["cdn"], ["firewall", "server", "server"], ["cache", "servers"], ["zones", "servers"], ["shard", "shard", "shard"], ["servers"]];

describe("Keep It Alive", () => {
  it("can be won with every heart by buying what the forecasts call for", () => {
    const play = createSurvival();
    GOOD_PLAN.forEach((items, wave) => {
      for (const id of items) {
        const before = play.game.getState().coins;
        play.game.getState().buy(id);
        expect(play.game.getState().coins, `${id} before wave ${wave + 1} with ${Math.floor(before)} coins`).toBeLessThan(before);
      }
      playWave(play);
    });
    const { phase, hearts, results } = play.game.getState();
    expect({ phase, hearts }, JSON.stringify(results)).toEqual({ phase: "won", hearts: 3 });
    expect(survivalStars({ phase, hearts })).toBe(3);
  });
  it("is lost by doing nothing", () => {
    const play = createSurvival();
    for (let i = 0; i < WAVES.length; i++) playWave(play);
    expect(play.game.getState()).toMatchObject({ phase: "lost", hearts: 0 });
    expect(survivalStars(play.game.getState())).toBe(0);
  });
  it("makes each part matter: leaving one out loses a wave", () => {
    for (const missing of ["balancer", "cdn", "firewall", "cache", "zones", "shard"]) {
      const play = createSurvival();
      for (const items of GOOD_PLAN) {
        for (const id of items) if (id !== missing) play.game.getState().buy(id);
        playWave(play);
      }
      expect(play.game.getState().results.some((result) => !result.survived), missing).toBe(true);
    }
  });
  it("refuses what you cannot afford or already own", () => {
    const { sim, game } = createSurvival();
    game.getState().buy("cache");
    expect(game.getState().coins).toBe(START_COINS);
    game.getState().buy("balancer");
    game.setState({ coins: 500 });
    game.getState().buy("balancer");
    game.getState().buy("nonsense");
    expect(game.getState().coins).toBe(500);
    expect(sim.getState().design.parts).toHaveLength(4);
  });
  it("makes room on the board when a card grows", () => {
    const { sim, game } = createSurvival();
    game.setState({ coins: 900 });
    for (const id of ["cache", "shard", "shard", "shard"]) game.getState().buy(id);
    const [db, cache] = ["rds", "elasticache"].map((service) => sim.getState().design.parts.find((part) => part.service === service)!);
    expect(Math.abs(db.y - cache.y)).toBeGreaterThan(120);
  });
  it("starts afresh, and repairs what a wave broke", () => {
    const play = createSurvival();
    playWave(play);
    play.game.getState().buy("balancer");
    play.game.getState().again();
    expect(play.game.getState()).toMatchObject({ phase: "plan", wave: 0, coins: START_COINS, results: [] });
    expect(play.sim.getState().design.parts).toHaveLength(3);
    playWave(play);
    expect(play.game.getState().results[0].survived).toBe(true);
  });
  it("cannot be paused into extra coins or played after the end", () => {
    const play = createSurvival();
    playWave(play);
    const { coins } = play.game.getState();
    play.sim.getState().advance(20);
    expect(play.game.getState().coins).toBe(coins);
    expect(coins).toBeCloseTo(START_COINS + WAVES[0].reward, 0);
  });
});

describe("What Broke?", () => {
  it.each(CASES)("$id: broken at first, cured by the right answer and by no other", (item) => {
    const successAfter = (index: number | null) => {
      const store = openCase(item);
      if (index !== null) applyCure(store, [item.cure, ...item.decoys][index]);
      store.getState().advance(80);
      const metrics = store.getState().metrics!;
      return metrics.successRate >= 0.99 && metrics.backlog < 100;
    };
    expect(successAfter(null)).toBe(false);
    expect(successAfter(0)).toBe(true);
    item.decoys.forEach((decoy, i) => expect(successAfter(i + 1), decoy.label).toBe(false));
    expect(item.design.parts.map((part) => part.id)).toContain(item.culprit);
    expect(findLesson(item.lesson)).toBeDefined();
  });
  it("shows facts for every part", () => {
    for (const item of CASES) {
      const { design, metrics } = openCase(item).getState();
      for (const part of design.parts) {
        const facts = evidenceFor(part, metrics!.parts[part.id], design);
        expect(facts.length).toBeGreaterThan(0);
        expect(facts.join()).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });
  it("shows the idle consumers that the complaint mentions", () => {
    const { design, metrics } = openCase(CASES.find((item) => item.id === "narrow-road")!).getState();
    const readers = design.parts.find((part) => part.id === "readers")!;
    expect(evidenceFor(readers, metrics!.parts.readers, design)[0]).toContain("8 with nothing to do");
  });
  it("rewards few looks and few mistakes", () => {
    expect(caseScore(1, 0)).toBe(100);
    expect(caseScore(3, 1)).toBe(55);
    expect(caseScore(9, 9)).toBe(10);
    expect(caseStars(500)).toBe(3);
    expect(caseStars(50)).toBe(0);
  });
  it("shuffles without losing anything", () => {
    expect(shuffled(CASES, seeded(4)).map((item) => item.id).sort()).toEqual(CASES.map((item) => item.id).sort());
  });
});

describe("You Are the Load Balancer", () => {
  const rounds = Array.from({ length: 300 }, (_, seed) => makeRound(seeded(seed)));
  const served = (round: ReturnType<typeof makeRound>, method: "round-robin" | "least-busy") => autopilot(round, method).at(-1)!.served;

  it("accounts for every request and never overfills a line", () => {
    for (const round of rounds) for (const method of ["round-robin", "least-busy"] as const) {
      const states = autopilot(round, method);
      expect(states).toHaveLength(TURNS + 1);
      for (const { turn, served: ok, lost, queues } of states) {
        expect(ok + lost).toBe(turn);
        expect(Math.max(...queues)).toBeLessThanOrEqual(ROOM);
      }
    }
  });
  it("shows that least busy beats taking turns", () => {
    const mean = (method: "round-robin" | "least-busy") => rounds.reduce((sum, round) => sum + served(round, method), 0) / rounds.length;
    expect(mean("least-busy")).toBeGreaterThan(mean("round-robin") + 0.8);
    expect(mean("least-busy")).toBeLessThan(TURNS);
    expect(rounds.filter((round) => served(round, "least-busy") < served(round, "round-robin")).length).toBeLessThan(rounds.length * 0.1);
  });
  it("loses a request sent to a dead or full server, or not sent at all", () => {
    const round = rounds[0];
    const { server, from } = round.outage;
    expect(isDown(round, server, from)).toBe(true);
    expect(send(round, { ...emptyLines(), turn: from }, server).lost).toBe(1);
    expect(send(round, { ...emptyLines(), queues: [ROOM, 0, 0] }, 0).lost).toBe(1);
    expect(playAll(round, () => null).at(-1)).toMatchObject({ served: 0, lost: TURNS });
  });
  it("gives three stars for matching the best method", () => {
    expect([balancerStars(28, 28, 25), balancerStars(26, 28, 25), balancerStars(20, 28, 25), balancerStars(3, 28, 25)]).toEqual([3, 2, 1, 0]);
  });
});

describe("Beat the Cache", () => {
  const rounds = Array.from({ length: 200 }, (_, seed) => makeCacheRound(seeded(seed)));

  it("asks the player only when the cache is full and the video is missing", () => {
    let entries: CacheEntry[] = [];
    for (const [now, id] of ["a", "b", "c", "d"].entries()) entries = request(entries, id, now)!.entries;
    expect(entries).toHaveLength(SLOTS);
    expect(request(entries, "a", 5)!.hit).toBe(true);
    expect(request(entries, "e", 5)).toBeNull();
    expect(request(entries, "e", 5, "zzz")).toBeNull();
    expect(request(entries, "e", 5, "b")!.entries.map((entry) => entry.key)).toEqual(["a", "e", "c", "d"]);
  });
  it("never lets a rule beat knowing the future", () => {
    for (const { requests } of rounds) for (const policy of ["LRU", "LFU", "FIFO"] as const) expect(policyHits(requests, policy)).toBeLessThanOrEqual(perfectHits(requests));
  });
  it("can be won by keeping what the headline says is trending", () => {
    const wins = rounds.filter(({ requests, headlines }) => {
      let entries: CacheEntry[] = [];
      let hits = 0;
      requests.forEach((id, now) => {
        const headline = headlines.findLast(({ from }) => from <= now)!.text.toLowerCase();
        const oldest = [...entries].sort((a, b) => a.lastUsed - b.lastUsed);
        const victim = (oldest.find((entry) => !headline.includes(entry.key)) ?? oldest[0])?.key;
        const result = request(entries, id, now, victim)!;
        entries = result.entries;
        if (result.hit) hits++;
      });
      return cacheStars(hits, policyHits(requests, "LRU"), policyHits(requests, "LFU")) === 3;
    });
    expect(wins.length / rounds.length).toBeGreaterThan(0.75);
  });
});

describe("game texts", () => {
  it("use the chosen names, and every lesson link works", () => {
    const texts = [
      ...WAVES.flatMap((wave) => [wave.title, wave.forecast, wave.tip]),
      ...SHOP.flatMap((item) => [item.name, item.text]),
      ...CASES.flatMap((item) => [item.title, item.report, item.because, item.cure.label, ...item.decoys.map((decoy) => decoy.label)]),
    ];
    for (const text of texts) expect(withNames(text, "open")).not.toMatch(/[{}]|\b(AWS|EC2|RDS|ElastiCache|CloudFront|WAF|MSK)\b/);
    for (const wave of WAVES) expect(findLesson(wave.lesson), wave.lesson).toBeDefined();
  });
});
