"use client";

import { useState } from "react";
import { Board } from "@/components/canvas/board";
import { Legend, Readouts } from "@/components/panels/traffic-bar";
import { SimulatorProvider, useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { Button } from "@/components/ui/controls";
import { ServiceLogo, useFace, useNames } from "@/components/ui/service-logo";
import { applyCure, CASES, CASES_PER_GAME, caseScore, caseStars, evidenceFor, openCase, shuffled, type Case, type Cure } from "@/games/cases";
import { recordResult } from "@/lib/preferences";
import type { Part } from "@/engine/types";
import { FocusHeading, Intro, Result } from "./game-parts";

interface Opened {
  item: Case;
  store: ReturnType<typeof openCase>;
  cures: Cure[];
}

const open = (item: Case): Opened => ({ item, store: openCase(item), cures: shuffled([item.cure, ...item.decoys], Math.random) });

export function CaseGame() {
  const [queue, setQueue] = useState<Case[]>([]);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [scores, setScores] = useState<number[]>([]);

  function begin() {
    const cases = shuffled(CASES, Math.random).slice(0, CASES_PER_GAME);
    setQueue(cases);
    setScores([]);
    setOpened(open(cases[0]));
  }
  function close(score: number) {
    const next = [...scores, score];
    setScores(next);
    if (next.length < queue.length) return setOpened(open(queue[next.length]));
    setOpened(null);
    const total = next.reduce((sum, value) => sum + value, 0);
    recordResult("what-broke", { stars: caseStars(total), score: total });
  }

  if (opened) return <SimulatorProvider key={opened.item.id} store={opened.store}><Investigation {...opened} number={scores.length + 1} total={scores.reduce((sum, value) => sum + value, 0)} onClose={close} /></SimulatorProvider>;
  if (scores.length > 0) return <Verdict queue={queue} scores={scores} onAgain={begin} />;
  return (
    <Intro id="what-broke" onStart={begin}>
      <ul className="list-disc space-y-1.5 pl-5">
        <li>Read the complaint, then click a part to look inside. The first look is free, and each one after costs 10 points.</li>
        <li>When you are sure, accuse a part and choose the cure. A wrong guess costs 25.</li>
        <li>Careful: the part that is suffering most is not always the one to blame.</li>
      </ul>
    </Intro>
  );
}

type Stage = "look" | "cure" | "solved";

function Investigation({ item, cures, number, total, onClose }: Opened & { number: number; total: number; onClose: (score: number) => void }) {
  const store = useSimulatorStore();
  const names = useNames();
  const design = useSimulator((state) => state.design);
  const [inspected, setInspected] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("look");
  const [mistakes, setMistakes] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const worth = caseScore(inspected.size, mistakes);
  const part = design.parts.find((candidate) => candidate.id === selected);

  function look(id: string) {
    if (stage !== "look") return;
    setSelected(id);
    setMessage(null);
    if (!inspected.has(id)) setInspected(new Set([...inspected, id]));
  }
  function accuse(id: string) {
    if (id === item.culprit) {
      setStage("cure");
      setMessage(null);
      return;
    }
    setMistakes(mistakes + 1);
    setMessage(`Not guilty. It may be suffering, but something else is the cause. Wrong guesses: ${mistakes + 1}.`);
  }
  function treat(cure: Cure) {
    if (cure !== item.cure) {
      setMistakes(mistakes + 1);
      setMessage(`“${cure.label}” was tried, and the problem is still there. Think about what this part is missing.`);
      return;
    }
    applyCure(store, cure);
    store.getState().setSpeed(4);
    setMessage(null);
    setStage("solved");
  }

  return (
    <main className="grid lg:h-[calc(100dvh-3.5rem)] lg:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="relative h-[42vh] min-h-72 lg:h-auto lg:flex-1">
          <Board editable={false} revealed={stage === "solved" ? undefined : inspected} onPartClick={look} />
          <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-board/90 px-1"><Legend /></div>
        </div>
        <Readouts compact />
      </div>
      <aside className="min-h-0 space-y-4 overflow-y-auto border-rule bg-paper p-5 lg:border-l">
        <p className="flex justify-between text-sm"><span>Case {number} of {CASES_PER_GAME}</span><span className="tabular-nums">Score {total}, this case is worth <strong>{worth}</strong></span></p>
        <FocusHeading keepScroll className="text-2xl leading-tight">{item.title}</FocusHeading>
        <p className="text-lg leading-snug">{names(item.report)}</p>

        {stage === "look" && (
          <>
            <div role="group" aria-label="Look inside" className="flex flex-wrap gap-2">
              {design.parts.map((candidate) => <LookButton key={candidate.id} part={candidate} active={candidate.id === selected} seen={inspected.has(candidate.id)} onLook={() => look(candidate.id)} />)}
            </div>
            {part && <Evidence part={part} onAccuse={() => accuse(part.id)} />}
          </>
        )}
        {stage === "cure" && (
          <div>
            <FocusHeading level="h2" className="text-lg">You found it. What is the cure?</FocusHeading>
            <div className="mt-3 space-y-2">{cures.map((cure) => <Button key={cure.label} className="min-h-12 w-full justify-start text-left text-base" onClick={() => treat(cure)}>{names(cure.label)}</Button>)}</div>
          </div>
        )}
        <p role="status" className={message ? "rounded-lg bg-warn-soft p-3" : "sr-only"}>{message}</p>
        {stage === "solved" && (
          <div className="space-y-4">
            <div className="rounded-lg bg-good-soft p-4"><FocusHeading level="h2" className="text-lg">Case closed, {worth} points</FocusHeading><p className="mt-1 leading-relaxed">{names(item.because)}</p></div>
            <p>Watch the board: the system is recovering.</p>
            <Button tone="primary" className="min-h-12 w-full text-base" onClick={() => onClose(worth)}>{number < CASES_PER_GAME ? "Next case" : "See your result"}</Button>
          </div>
        )}
      </aside>
    </main>
  );
}

function LookButton({ part, active, seen, onLook }: { part: Part; active: boolean; seen: boolean; onLook: () => void }) {
  const face = useFace(part.service);
  return (
    <button type="button" aria-pressed={active} onClick={onLook} className={`flex min-h-10 items-center gap-2 rounded-lg border-2 px-2.5 text-sm font-semibold hover:bg-marker-soft aria-pressed:border-marker aria-pressed:bg-marker-soft ${seen ? "border-rule" : "border-dashed border-pencil"}`}>
      <ServiceLogo service={part.service} size={22} />{face.short}{seen && <span className="sr-only"> (seen)</span>}
    </button>
  );
}

function Evidence({ part, onAccuse }: { part: Part; onAccuse: () => void }) {
  const face = useFace(part.service);
  const metrics = useSimulator((state) => state.steadyMetrics?.parts[part.id]);
  const design = useSimulator((state) => state.design);
  return (
    <div className="rounded-xl border-2 border-ink p-4">
      <h2 className="text-lg">Inside {face.short}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 tabular-nums">{metrics && evidenceFor(part, metrics, design).map((fact) => <li key={fact}>{fact}</li>)}</ul>
      {part.kind !== "client" && <Button tone="danger" className="mt-3 w-full" onClick={onAccuse}>This is the cause</Button>}
    </div>
  );
}

function Verdict({ queue, scores, onAgain }: { queue: Case[]; scores: number[]; onAgain: () => void }) {
  const total = scores.reduce((sum, value) => sum + value, 0);
  const stars = caseStars(total);
  const hardest = queue[scores.indexOf(Math.min(...scores))];
  return (
    <Result title={stars === 3 ? "Nothing escapes you" : stars > 0 ? "Cases closed" : "The trail went cold"} stars={stars} onAgain={onAgain} links={[{ href: `/learn/${hardest.lesson}`, label: "Lesson for your hardest case" }]}>
      <p>You scored <strong>{total}</strong> of {queue.length * 100} points.</p>
      <ul className="border-t border-rule">{queue.map((item, i) => <li key={item.id} className="flex justify-between gap-4 border-b border-rule py-2"><span>{item.title}</span><strong className="tabular-nums">{scores[i]}</strong></li>)}</ul>
      <p>Good engineers do the same thing at three in the morning: look at the busiest part first, then ask what makes it busy.</p>
    </Result>
  );
}
