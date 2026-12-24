"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Toggle } from "@/components/ui/controls";
import { autopilot, balancerStars, decisionMs, emptyLines, isDown, makeRound, ROOM, send, SERVERS, TURNS, type LineState, type Round } from "@/games/balancer";
import { recordResult, useReducedMotion } from "@/lib/preferences";
import { FocusHeading, Intro, Result, useTurnGuard } from "./game-parts";

const REPLAY_MS = 170;
const FALL_PX = 96;

function onVisibility(listener: () => void) {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}
const usePageHidden = () => useSyncExternalStore(onVisibility, () => document.hidden, () => false);

export function BalancerGame() {
  const reducedMotion = useReducedMotion();
  const [relaxedChoice, setRelaxed] = useState<boolean | null>(null);
  const relaxed = relaxedChoice ?? reducedMotion;
  const [round, setRound] = useState<Round | null>(null);
  const [history, setHistory] = useState<LineState[]>([]);

  const begin = () => {
    setRound(makeRound(Math.random));
    setHistory([emptyLines()]);
  };
  if (!round) {
    return (
      <Intro id="load-balancer" onStart={begin}>
        <ul className="mb-4 list-disc space-y-1.5 pl-5">
          <li>Press A, B or C, or tap a server. Requests are small or heavy, and each server finishes one block of work per turn.</li>
          <li>A server has room for {ROOM} blocks. One will crash along the way.</li>
          <li>Afterwards, two automatic balancers play the same round against you.</li>
        </ul>
        <Toggle label="Take my time" help="No countdown. The score works the same way." checked={relaxed} onChange={setRelaxed} />
      </Intro>
    );
  }
  if (history.length > TURNS) return <Showdown round={round} you={history} onAgain={begin} />;
  return <Playing round={round} history={history} relaxed={relaxed} onSend={(server) => setHistory([...history, send(round, history[history.length - 1], server)])} />;
}

function Playing({ round, history, relaxed, onSend }: { round: Round; history: LineState[]; relaxed: boolean; onSend: (server: number | null) => void }) {
  const state = history[history.length - 1];
  const before = history[history.length - 2];
  const { turn, queues, served, lost } = state;
  const size = round.sizes[turn];
  const justLost = before !== undefined && lost > before.lost;
  const time = decisionMs(turn);
  const pageHidden = usePageHidden();
  const { server: crashed, from, to } = round.outage;
  const news = turn === from ? `Server ${SERVERS[crashed]} has crashed. Keep away from it.` : turn === to ? `Server ${SERVERS[crashed]} is back.` : "";
  const isReady = useTurnGuard(turn);
  const choose = (server: number) => { if (isReady()) onSend(server); };
  // A fresh countdown for each turn, and after coming back to the page.
  const countdown = `${turn}-${pageHidden}`;

  useEffect(() => {
    if (relaxed || pageHidden) return;
    const timer = setTimeout(() => onSend(null), time);
    return () => clearTimeout(timer);
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      const server = SERVERS.findIndex((name, i) => event.key.toUpperCase() === name || event.key === String(i + 1));
      if (server !== -1) choose(server);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <main className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-3xl px-5 py-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <FocusHeading className="text-2xl">Request {turn + 1} of {TURNS}</FocusHeading>
        <p className="tabular-nums"><strong className="text-good">{served} served</strong>, <strong className={lost > 0 ? "text-danger" : ""}>{lost} lost</strong></p>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-board">{!relaxed && <div key={countdown} className="h-full origin-left bg-ink" style={{ animation: `game-drain ${time}ms linear both` }} />}</div>

      <div className="relative mt-4 rounded-2xl bg-board px-4 pb-4 pt-3 sm:px-8">
        <div className="flex h-48 justify-center">
          <div key={countdown} style={{ "--fall": `${FALL_PX}px`, animation: relaxed ? undefined : `game-fall ${time}ms linear both` } as React.CSSProperties} className="h-fit rounded-xl bg-paper p-2.5 text-center ring-2 ring-marker">
            <span className="flex gap-1">{Array.from({ length: size }, (_, i) => <span key={i} className="size-5 rounded bg-marker" />)}</span>
            <span className="mt-1 block text-sm font-bold">{size} block{size > 1 ? "s" : ""} of work</span>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 sm:gap-6">
          {SERVERS.map((name, i) => {
            const down = isDown(round, i, turn);
            const room = ROOM - queues[i];
            return (
              <button key={name} type="button" onClick={() => choose(i)} aria-label={down ? `Server ${name}, crashed` : `Send to server ${name}, room for ${room}`} className={`rounded-xl border-2 bg-paper p-2.5 ${down ? "border-dashed border-danger bg-danger-soft" : "border-rule hover:border-marker hover:bg-marker-soft"}`}>
                <span aria-hidden className="flex h-48 flex-col-reverse gap-1">
                  {Array.from({ length: ROOM }, (_, slot) => <span key={slot} className={`flex-1 rounded ${slot < queues[i] ? (down ? "bg-pencil" : queues[i] >= ROOM - 1 ? "bg-danger" : queues[i] >= ROOM - 3 ? "bg-warn-fill" : "bg-ink") : "bg-board"}`} />)}
                </span>
                <span className="mt-2 block text-2xl font-extrabold">{name}</span>
                <span className="block text-sm">{down ? "Crashed" : `Room for ${room}`}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-4 min-h-7 text-lg font-semibold">{justLost && <span className="text-danger">That request was lost. </span>}{news}</p>
      <p role="status" className="sr-only">{justLost && "Lost. "}{news} Request {turn + 1}: {size} block{size > 1 ? "s" : ""}. {SERVERS.map((name, i) => `${name} ${isDown(round, i, turn) ? "crashed" : `room ${ROOM - queues[i]}`}`).join(", ")}.</p>
    </main>
  );
}

function Showdown({ round, you, onAgain }: { round: Round; you: LineState[]; onAgain: () => void }) {
  const players = useMemo(() => [
    { label: "You", states: you },
    { label: "Take turns", states: autopilot(round, "round-robin") },
    { label: "Least busy", states: autopilot(round, "least-busy") },
  ], [round, you]);
  const [turn, setTurn] = useState(0);
  const finished = turn >= TURNS;
  const [mine, turns, leastBusy] = players.map(({ states }) => states[TURNS].served);
  const stars = balancerStars(mine, leastBusy, turns);
  const next = useCallback(() => setTurn((value) => Math.min(TURNS, value + 1)), []);

  useEffect(() => recordResult("load-balancer", { stars, score: mine }), [stars, mine]);
  useEffect(() => {
    if (finished) return;
    const timer = setInterval(next, REPLAY_MS);
    return () => clearInterval(timer);
  }, [finished, next]);

  if (!finished) {
    return (
      <main className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-4xl px-5 py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FocusHeading className="text-3xl">Same requests, three balancers</FocusHeading>
          <button type="button" className="font-semibold text-marker underline underline-offset-4" onClick={() => setTurn(TURNS)}>Skip to the result</button>
        </div>
        <ul className="mt-6 grid gap-5 sm:grid-cols-3">
          {players.map(({ label, states }) => (
            <li key={label} className="rounded-xl bg-board p-4">
              <h2 className="text-xl">{label}</h2>
              <div aria-hidden className="mt-3 grid h-44 grid-cols-3 gap-2">
                {states[turn].queues.map((queue, i) => (
                  <span key={SERVERS[i]} className={`flex flex-col-reverse overflow-hidden rounded-lg ${isDown(round, i, turn) ? "bg-danger-soft" : "bg-paper"}`}>
                    <span className={`transition-[height] duration-150 ${queue >= ROOM - 1 ? "bg-danger" : "bg-ink"}`} style={{ height: `${(queue / ROOM) * 100}%` }} />
                  </span>
                ))}
              </div>
              <p className="mt-3 text-lg tabular-nums"><strong>{states[turn].served}</strong> served, <strong className="text-danger">{states[turn].lost}</strong> lost</p>
            </li>
          ))}
        </ul>
      </main>
    );
  }
  return (
    <Result title={stars === 3 ? "As good as the machine" : stars === 2 ? "At least as good as taking turns" : "The machine wins this one"} stars={stars} onAgain={onAgain} links={[{ href: "/learn/load-balancing", label: "Load balancer lesson" }, { href: "/concepts/load-balancing", label: "How it chooses" }]}>
      <ul className="grid grid-cols-3 gap-4 text-center">
        {players.map(({ label, states }) => <li key={label} className="rounded-xl bg-board p-4"><span className="block text-4xl font-extrabold tabular-nums">{states[TURNS].served}</span>{label}</li>)}
      </ul>
      <p>Each number is how many of {TURNS} requests were served.</p>
      {turns >= leastBusy && <p>This round was kind to taking turns. Play a few more and least busy pulls ahead.</p>}
      <p><strong>Taking turns</strong> is fair in number but not in work: it can give a heavy request to a server that is already buried. <strong>Least busy</strong> looks at the lines first, which is probably what you did by instinct. Both skipped the crashed server, because a balancer keeps checking who is healthy.</p>
    </Result>
  );
}
