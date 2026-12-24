"use client";

import { useCallback, useEffect, useState } from "react";
import { cacheStars, headlineAt, makeCacheRound, perfectHits, policyHits, request, SLOTS, videoOf, type CacheRound } from "@/games/cache";
import type { CacheEntry } from "@/components/demos/concept-logic";
import { recordResult } from "@/lib/preferences";
import { FocusHeading, Intro, Result, ScoreBars, useTurnGuard } from "./game-parts";

const SHOW_MS = 750;

interface Play {
  round: CacheRound;
  turn: number;
  entries: CacheEntry[];
  hits: number;
}

export function CacheGame() {
  const [play, setPlay] = useState<Play | null>(null);
  const begin = () => setPlay({ round: makeCacheRound(Math.random), turn: 0, entries: [], hits: 0 });

  const step = useCallback((victim?: string) => setPlay((now) => {
    if (!now || now.turn >= now.round.requests.length) return now;
    const result = request(now.entries, now.round.requests[now.turn], now.turn, victim);
    return result ? { ...now, turn: now.turn + 1, entries: result.entries, hits: now.hits + (result.hit ? 1 : 0) } : now;
  }), []);

  if (!play) {
    return (
      <Intro id="beat-the-cache" onStart={begin}>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>If the video is already in your cache, that is a hit: instant, and one point.</li>
          <li>If not, it has to be fetched. When all {SLOTS} places are taken, tap the one to throw out, or press 1 to {SLOTS}.</li>
          <li>Read the headline. What people want changes twice during the round.</li>
        </ul>
      </Intro>
    );
  }
  if (play.turn >= play.round.requests.length) return <Comparison play={play} onAgain={begin} />;
  return <Playing play={play} step={step} />;
}

function Playing({ play, step }: { play: Play; step: (victim?: string) => void }) {
  const { round, turn, entries, hits } = play;
  const id = round.requests[turn];
  const wanted = videoOf(id);
  const outcome = request(entries, id, turn);
  const mustChoose = outcome === null;
  const isReady = useTurnGuard(turn);
  const evict = useCallback((victim: string) => { if (isReady()) step(victim); }, [isReady, step]);

  useEffect(() => {
    if (mustChoose) return;
    const timer = setTimeout(step, SHOW_MS);
    return () => clearTimeout(timer);
  }, [turn, mustChoose, step]);
  useEffect(() => {
    if (!mustChoose) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const entry = entries[Number(event.key) - 1];
      if (entry) evict(entry.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mustChoose, entries, evict]);

  return (
    <main className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-3xl px-5 py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <FocusHeading className="text-2xl">Request {turn + 1} of {round.requests.length}</FocusHeading>
        <p className="text-lg tabular-nums"><strong className="text-good">{hits} hits</strong></p>
      </div>
      <p className="mt-3 rounded-lg bg-ink px-4 py-2.5 font-semibold text-white" aria-live="polite">{headlineAt(round, turn)}</p>

      <div className="mt-6 flex items-center gap-5">
        <span key={turn} aria-hidden className="grid size-24 shrink-0 place-items-center rounded-2xl bg-marker-soft text-6xl ring-3 ring-marker" style={{ animation: "game-pop 220ms both" }}>{wanted.picture}</span>
        <p aria-live="polite" className="min-h-20 text-xl leading-snug">
          Someone wants <strong>{wanted.name}</strong>.<br />
          {mustChoose ? <strong className="text-danger">Not here, and your cache is full. What goes?</strong> : outcome.hit ? <strong className="text-good">A hit!</strong> : <span>Not here yet. Fetched and stored.</span>}
        </p>
      </div>

      <h2 className="mt-7 text-lg">Your cache</h2>
      <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: SLOTS }, (_, slot) => {
          const entry = entries[slot];
          if (!entry) return <li key={slot} className="grid min-h-44 place-items-center rounded-2xl border-2 border-dashed border-rule text-pencil">Free</li>;
          const video = videoOf(entry.key);
          const isHit = !mustChoose && entry.key === id;
          const age = turn - entry.lastUsed;
          return (
            <li key={slot}>
              <button type="button" disabled={!mustChoose} onClick={() => evict(entry.key)} aria-label={`Throw out ${video.name}, asked for ${entry.uses} times, last ${age} requests ago`} className={`min-h-44 w-full rounded-2xl border-2 p-3 text-center ${isHit ? "border-good bg-good-soft" : mustChoose ? "border-ink bg-paper hover:border-danger hover:bg-danger-soft" : "border-rule bg-paper"}`}>
                <span aria-hidden className="block text-5xl leading-tight">{video.picture}</span>
                <span className="mt-1 block text-lg font-bold">{video.name}</span>
                <span className="block text-sm text-pencil">Asked {entry.uses}×</span>
                <span className="block text-sm text-pencil">Last: {age} ago</span>
              </button>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

function Comparison({ play, onAgain }: { play: Play; onAgain: () => void }) {
  const { hits, round } = play;
  const { requests } = round;
  const [lru, lfu, perfect] = [policyHits(requests, "LRU"), policyHits(requests, "LFU"), perfectHits(requests)];
  const stars = cacheStars(hits, lru, lfu);
  useEffect(() => recordResult("beat-the-cache", { stars, score: hits }), [stars, hits]);
  return (
    <Result title={stars === 3 ? "You beat the cache" : stars === 2 ? "You beat one of them" : "The cache remembers better"} stars={stars} onAgain={onAgain} links={[{ href: "/learn/caching", label: "Caching lesson" }, { href: "/concepts/cache-eviction", label: "Try the rules yourself" }]}>
      <p>Hits out of {requests.length} requests:</p>
      <ScoreBars most={requests.length} rows={[{ label: "You", value: hits, you: true }, { label: "Least recently used", value: lru }, { label: "Least often used", value: lfu }, { label: "Knowing the future", value: perfect }]} />
      <p><strong>Least recently used</strong> adapts when tastes change, so it is a common default. <strong>Least often used</strong> clings to old favourites after they stop being popular. You could read the headline, which is something real caches cannot do.</p>
      <p>Even knowing the future does not give a hit every time. The first request for anything must always be fetched.</p>
    </Result>
  );
}
