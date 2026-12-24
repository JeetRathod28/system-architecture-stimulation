"use client";

import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { Board } from "@/components/canvas/board";
import { useFindings } from "@/components/panels/coach";
import { Legend, Readouts } from "@/components/panels/traffic-bar";
import { SimulatorProvider, useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { Button, Toggle } from "@/components/ui/controls";
import { ServiceLogo, useNames } from "@/components/ui/service-logo";
import { createSurvival, PASS_MARK, SHOP, START_HEARTS, survivalStars, WAVE_SECONDS, WAVES, type SurvivalState } from "@/games/survival";
import { formatCount, formatPercent } from "@/lib/format";
import { recordResult } from "@/lib/preferences";
import { FocusHeading, Intro, Result } from "./game-parts";

const NORMAL_SPEED = 2;
const FAST_SPEED = 4;

type Play = ReturnType<typeof createSurvival>;

export function SurvivalGame() {
  const [play] = useState(createSurvival);
  const [started, setStarted] = useState(false);
  if (!started) {
    return (
      <Intro id="keep-it-alive" onStart={() => setStarted(true)}>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>You begin with one server, a database and a few coins.</li>
          <li>Read the forecast, buy what it calls for, then start the wave. You can also buy during a wave.</li>
          <li>Serve fewer than {formatPercent(PASS_MARK)} of the visitors in a wave and you lose a heart. You have {START_HEARTS}.</li>
          <li>Survive all {WAVES.length} waves. Each heart you keep is a star.</li>
          <li className="lg:hidden">This game is easier to play on a laptop, where the board and the shop fit side by side.</li>
        </ul>
      </Intro>
    );
  }
  return <SimulatorProvider store={play.sim}><Match game={play.game} /></SimulatorProvider>;
}

function Match({ game }: { game: Play["game"] }) {
  const state = useStore(game);
  const { phase } = state;
  const over = phase === "won" || phase === "lost";

  useEffect(() => {
    if (!over) return;
    const { served, ...rest } = game.getState();
    recordResult("keep-it-alive", { stars: survivalStars(rest), score: Math.round(served) });
  }, [over, game]);

  if (over) return <Ending state={state} />;
  return (
    <main className="flex flex-col lg:h-[calc(100dvh-3.5rem)]">
      <ScoreBar state={state} />
      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="relative h-[42vh] min-h-72 lg:h-auto lg:flex-1">
            <Board editable={false} />
            <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-board/90 px-1"><Legend /></div>
          </div>
          <Readouts compact />
          <Briefing state={state} />
        </div>
        <Shop state={state} />
      </div>
    </main>
  );
}

function ScoreBar({ state }: { state: SurvivalState }) {
  const time = useSimulator((sim) => sim.sim.time);
  const { wave, phase, hearts, coins, served, results } = state;
  return (
    <div className="border-b border-rule bg-paper px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <FocusHeading className="text-lg">Wave {wave + 1} of {WAVES.length}: {WAVES[wave].title}</FocusHeading>
        <p role="img" aria-label={`${hearts} ${hearts === 1 ? "heart" : "hearts"} left`} className="flex gap-1">
          {Array.from({ length: START_HEARTS }, (_, i) => (
            <svg key={`${i}-${i < hearts}`} viewBox="0 0 24 22" width={24} height={22} aria-hidden style={i === hearts && results.length > 0 ? { animation: "game-shake 160ms 3" } : undefined}>
              <path d="M12 21 C4 14 1.5 10.5 1.5 6.8 A5.3 5.3 0 0 1 12 5 A5.3 5.3 0 0 1 22.5 6.8 C22.5 10.5 20 14 12 21 Z" strokeWidth={1.8} className={i < hearts ? "fill-danger stroke-danger" : "fill-none stroke-pencil"} />
            </svg>
          ))}
        </p>
        <p className="flex items-center gap-1.5 text-lg font-bold tabular-nums">
          <svg viewBox="0 0 20 20" width={20} height={20} aria-hidden><circle cx={10} cy={10} r={8.5} strokeWidth={2} className="fill-warn-fill stroke-warn" /></svg>
          {Math.floor(coins)} <span className="text-sm font-normal">coins</span>
        </p>
        <p className="text-sm tabular-nums">{formatCount(served)} visitors served</p>
      </div>
      <ol aria-label="Waves" className="mt-2 flex gap-1">
        {WAVES.map((item, i) => {
          const result = results[i];
          const fill = result ? 100 : i === wave && phase === "wave" ? Math.min(100, (time / WAVE_SECONDS) * 100) : 0;
          return (
            <li key={item.title} className="h-2 flex-1 overflow-hidden rounded-full bg-board">
              <span className="sr-only">{item.title}: {result ? (result.survived ? "survived" : "failed") : "to come"}</span>
              <span aria-hidden className={`block h-full ${result ? (result.survived ? "bg-good" : "bg-danger") : "bg-ink"}`} style={{ width: `${fill}%` }} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Briefing({ state }: { state: SurvivalState }) {
  const names = useNames();
  const store = useSimulatorStore();
  const speed = useSimulator((sim) => sim.speed);
  const trouble = useFindings().find((finding) => finding.severity !== "tip");
  const { phase, wave, results, start } = state;
  const last = results.at(-1);
  return (
    <section aria-label="What is happening" className="flex min-h-32 flex-wrap items-center justify-between gap-x-6 gap-y-3 bg-paper px-4 py-3">
      <div aria-live="polite" className="max-w-[62ch] flex-1 basis-80">
        {phase === "plan" ? (
          <>
            {last && (
              <p className="mb-1.5"><strong className={last.survived ? "text-good" : "text-danger"}>{last.survived ? "Survived." : "You lost a heart."}</strong> {last.title}: {formatPercent(last.success)} served. {!last.survived && names(WAVES[wave - 1].tip)}</p>
            )}
            <p className="text-lg leading-snug"><strong>Next, {WAVES[wave].title.toLowerCase()}:</strong> {names(WAVES[wave].forecast)}</p>
          </>
        ) : trouble ? <p className="text-lg leading-snug"><strong className={trouble.severity === "critical" ? "text-danger" : "text-warn"}>{trouble.title}.</strong> {trouble.severity === "critical" ? trouble.evidence : "Keep an eye on it."}</p> : <p className="text-lg">Holding steady. Coins are coming in.</p>}
      </div>
      {phase === "wave" && <Toggle label="Fast forward" checked={speed === FAST_SPEED} onChange={(fast) => store.getState().setSpeed(fast ? FAST_SPEED : NORMAL_SPEED)} />}
      {/* Stays in place during a wave, so keyboard users do not lose their spot. */}
      <Button tone="primary" aria-disabled={phase === "wave"} className="min-h-12 px-6 text-lg aria-disabled:opacity-60" onClick={start}>{phase === "wave" ? "Wave running" : `Start wave ${wave + 1}`}</Button>
    </section>
  );
}

function Shop({ state }: { state: SurvivalState }) {
  const design = useSimulator((sim) => sim.design);
  const names = useNames();
  return (
    <aside aria-label="Shop" className="min-h-0 overflow-y-auto border-t border-rule bg-paper p-4 lg:border-l lg:border-t-0">
      <h2 className="text-base">Shop</h2>
      <ul className="mt-2 space-y-1.5">
        {SHOP.map((item) => {
          const available = item.edits(design) !== null;
          const affordable = state.coins >= item.price;
          return (
            <li key={item.id}>
              <button type="button" disabled={!available || !affordable} onClick={() => state.buy(item.id)} className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg border border-rule px-2.5 py-2 text-left hover:not-disabled:border-marker hover:not-disabled:bg-marker-soft disabled:bg-board/60">
                <ServiceLogo service={item.service} size={34} />
                <span className="leading-tight"><span className="block text-[15px] font-bold">{names(item.name)}</span><span className="block text-xs text-pencil">{item.text}</span></span>
                <span className={`text-right text-sm font-bold tabular-nums ${available && !affordable ? "text-pencil" : ""}`}>{available ? <>{item.price}<span className="block text-xs font-normal">{affordable ? "coins" : "too dear"}</span></> : item.repeatable ? "Maximum" : "Owned"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

function Ending({ state }: { state: SurvivalState }) {
  const names = useNames();
  const { phase, results, served, again } = state;
  const failed = results.map((result, i) => ({ ...result, ...WAVES[i] })).filter((result) => !result.survived);
  const weakest = failed.at(-1);
  return (
    <Result title={phase === "won" ? (failed.length === 0 ? "Nothing got past you" : "You kept it alive") : "The system went dark"} stars={survivalStars(state)} onAgain={again}
      links={[{ href: `/learn/${weakest?.lesson ?? "capstone"}`, label: weakest ? "Open the lesson that helps" : "Try the cricket final lesson" }]}>
      <p>You survived {results.filter((result) => result.survived).length} of {WAVES.length} waves and served {formatCount(served)} visitors.</p>
      {failed.length > 0 ? (
        <>
          <h2 className="text-2xl">What went wrong</h2>
          <ul className="space-y-3">{failed.map((item) => <li key={item.title} className="rounded-lg bg-danger-soft p-3"><strong>{item.title}, {formatPercent(item.success)} served.</strong> {names(item.tip)}</li>)}</ul>
        </>
      ) : <p>You read each forecast and bought the part that fits the problem, not simply more servers. That is system design.</p>}
    </Result>
  );
}
