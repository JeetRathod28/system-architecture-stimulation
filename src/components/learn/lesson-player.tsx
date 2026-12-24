"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SimulatorProvider, useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { buttonClass } from "@/components/ui/button-class";
import { Button } from "@/components/ui/controls";
import { useFace, useNames } from "@/components/ui/service-logo";
import { Workbench } from "@/components/workbench";
import { CONCEPTS } from "@/content/concepts";
import { MEASURES, type Lesson } from "@/content/lesson-types";
import { LESSONS } from "@/content/lessons";
import { arrange } from "@/design/build";
import { applyEdits, editsAreDone } from "@/design/edits";
import { applyLessonRules, evaluateLesson } from "@/design/evaluate";
import { formatClock } from "@/lib/format";
import { finishedLessons } from "@/lib/preferences";
import { readStored, removeStored, writeStored } from "@/lib/storage";
import { parseProgress, progressKey, serialiseProgress } from "@/store/lesson-progress";
import type { Edit } from "@/engine/diagnose";
import { Recall } from "./recall";

const STAGES = ["Read the situation", "Watch it break", "Find the weak part", "Fix it, step by step", "Test your design", "Understand why", "Check yourself"] as const;
const LESSON_SPEED = 4;

export function LessonPlayer({ lesson }: { lesson: Lesson }) {
  return (
    <SimulatorProvider options={{ design: lesson.design, traffic: lesson.traffic, schedule: lesson.schedule, speed: LESSON_SPEED, running: false, constrain: (design) => applyLessonRules(lesson, design) }}>
      <Workbench guide={<Guide lesson={lesson} />} guideName="Lesson" lockTraffic hideCoach />
    </SimulatorProvider>
  );
}

function Guide({ lesson }: { lesson: Lesson }) {
  const store = useSimulatorStore();
  const [stage, setStage] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const number = LESSONS.findIndex((item) => item.id === lesson.id) + 1;

  const restored = useRef(false);
  const finished = useRef(false);

  useEffect(() => {
    const key = progressKey(lesson.id);
    if (!restored.current) {
      restored.current = true;
      const saved = parseProgress(readStored(key) ?? "", STAGES.length);
      if (saved && saved.stage > 0) {
        store.getState().load(applyLessonRules(lesson, saved.design), lesson.traffic);
        store.getState().setRunning(true);
        setTimeout(() => setStage(saved.stage), 0);
        return;
      }
    }
    if (stage === 0 || finished.current) {
      // Nothing to continue, so the lesson opens from the beginning next time.
      removeStored(key);
      return;
    }
    const save = () => {
      if (!finished.current) writeStored(key, serialiseProgress({ stage, design: store.getState().design, traffic: lesson.traffic }));
    };
    save();
    return store.subscribe((state, previous) => {
      if (state.design !== previous.design) save();
    });
  }, [store, lesson, stage]);

  function finish() {
    finished.current = true;
    removeStored(progressKey(lesson.id));
  }
  function startAgain() {
    store.getState().load(lesson.design, lesson.traffic);
    store.getState().setRunning(false);
    setStage(0);
  }
  function go(next: number) {
    finished.current = false;
    setStage(next);
    store.getState().select(null);
    if (next === 1) replay();
  }
  function replay() {
    store.getState().restart();
    store.getState().setRunning(true);
  }
  useEffect(() => {
    if (stage > 0) heading.current?.focus();
  }, [stage]);

  return (
    <div className="flex min-h-full flex-col p-4">
      <p className="text-sm text-pencil">Lesson {number} of {LESSONS.length}, {lesson.level.toLowerCase()}</p>
      <h1 className="text-xl leading-tight">{lesson.title}</h1>
      <ol aria-label="Progress" className="mt-3 flex gap-1">
        {STAGES.map((name, i) => (
          <li key={name} className="flex-1">
            <button type="button" disabled={i > stage} onClick={() => go(i)} aria-label={`${i + 1}. ${name}`} aria-current={i === stage ? "step" : undefined} className="block w-full py-2">
              <span className={`block h-1.5 rounded-full ${i < stage ? "bg-marker" : i === stage ? "bg-ink" : "bg-rule"}`} />
            </button>
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1} className="mt-2 text-base outline-none">{stage + 1}. {STAGES[stage]}</h2>
      <div className="mt-2 flex-1 space-y-3 text-[15px] leading-relaxed">
        {stage === 0 && <Situation lesson={lesson} onNext={() => go(1)} />}
        {stage === 1 && <WatchIt lesson={lesson} onReplay={replay} onNext={() => go(2)} />}
        {stage === 2 && <FindIt lesson={lesson} onNext={() => go(3)} />}
        {stage === 3 && <FixIt lesson={lesson} onReplay={replay} onNext={() => go(4)} />}
        {stage === 4 && <TestIt lesson={lesson} onBack={() => go(3)} onNext={() => go(5)} />}
        {stage === 5 && <Understand lesson={lesson} onNext={() => go(6)} />}
        {stage === 6 && <Finish lesson={lesson} onFinish={finish} next={LESSONS[number]} />}
      </div>
      {stage > 0 && <button type="button" className="mt-4 self-start text-sm font-semibold text-marker underline underline-offset-2" onClick={startAgain}>Start this lesson again</button>}
    </div>
  );
}

function Situation({ lesson, onNext }: { lesson: Lesson; onNext: () => void }) {
  const names = useNames();
  return (
    <>
      {lesson.story.map((paragraph) => <p key={paragraph}>{names(paragraph)}</p>)}
      <p className="rounded-lg bg-board p-3 text-sm"><strong>After this lesson you can:</strong> {lowerFirst(lesson.goal)}</p>
      <Button tone="primary" className="w-full" onClick={onNext}>Start the traffic</Button>
    </>
  );
}

function WatchIt({ lesson, onReplay, onNext }: { lesson: Lesson; onReplay: () => void; onNext: () => void }) {
  const time = useSimulator((state) => state.sim.time);
  const seen = time >= Math.min(lesson.duration, lesson.checks.at(-1)!.to) * 0.6;
  return (
    <>
      <p>{lesson.timeline}</p>
      <p>Watch the board. Amber means nearly full, red means failing. Keep an eye on “Successful requests” below it.</p>
      <Clock time={time} duration={lesson.duration} />
      <Button className="w-full" onClick={onReplay}>Play it again</Button>
      <Button tone="primary" className="w-full" onClick={onNext}>{seen ? "I saw it break" : "Skip ahead"}</Button>
    </>
  );
}

function Clock({ time, duration }: { time: number; duration: number }) {
  return (
    <div>
      <div className="h-2 overflow-hidden rounded-full bg-board"><div className="h-full rounded-full bg-ink" style={{ width: `${Math.min(100, (time / duration) * 100)}%` }} /></div>
      <p className="mt-1 text-xs tabular-nums text-pencil">{formatClock(Math.min(time, duration))} of {formatClock(duration)}</p>
    </div>
  );
}

function FindIt({ lesson, onNext }: { lesson: Lesson; onNext: () => void }) {
  const store = useSimulatorStore();
  const names = useNames();
  const selection = useSimulator((state) => state.selection);
  const parts = lesson.design.parts.filter((part) => part.kind !== "client");
  const picked = selection?.type === "part" ? selection.id : null;
  const right = picked === lesson.culprit.part;
  return (
    <>
      <p>Which part is the real limit? Click it on the board, or choose here.</p>
      <div className="flex flex-wrap gap-2">
        {parts.map((part) => <PartChoice key={part.id} service={part.service} id={part.id} active={picked === part.id} onPick={() => store.getState().select({ type: "part", id: part.id })} />)}
      </div>
      <div aria-live="polite">
        {picked && (right
          ? <p className="rounded-lg bg-good-soft p-3"><strong>Yes.</strong> {names(lesson.culprit.because)}</p>
          : <p className="rounded-lg bg-warn-soft p-3"><strong>Not this one.</strong> Compare how busy each part is. Which one is full, or stops the others from working?</p>)}
      </div>
      <Button tone={right ? "primary" : "plain"} className="w-full" onClick={onNext}>{right ? "Fix it" : "Show me the fix"}</Button>
    </>
  );
}

function PartChoice({ service, id, active, onPick }: { service: string; id: string; active: boolean; onPick: () => void }) {
  const face = useFace(service);
  return <button type="button" aria-pressed={active} onClick={onPick} className={buttonClass()}>{face.short}{/-\d+$/.test(id) || ["accounts", "orders", "catalogue"].includes(id) ? ` (${id})` : ""}</button>;
}

function FixIt({ lesson, onReplay, onNext }: { lesson: Lesson; onReplay: () => void; onNext: () => void }) {
  const store = useSimulatorStore();
  const names = useNames();
  const design = useSimulator((state) => state.design);
  const canUndo = useSimulator((state) => state.past.length > 0);
  const done = lesson.steps.map((step) => editsAreDone(design, step.edits));
  const current = done.indexOf(false);

  function doStep(edits: Edit[]) {
    store.getState().edit((before) => {
      const after = applyEdits(before, edits);
      return after.links === before.links ? after : arrange(after);
    });
    onReplay();
  }
  return (
    <>
      <p>Change the board yourself. Parts are in the tab above. A step is ticked as soon as the board shows it. If the lines get tangled, press “Tidy up”.</p>
      <ol className="space-y-3">
        {lesson.steps.map((step, i) => {
          const open = i === current;
          return (
            <li key={step.title} className={`rounded-lg border p-3 ${open ? "border-ink" : "border-rule"} ${!open && !done[i] ? "opacity-60" : ""}`}>
              <h3 className="flex items-start gap-2 leading-snug">
                <span aria-hidden className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-xs text-white ${done[i] ? "bg-good" : "bg-ink"}`}>{done[i] ? "✓" : i + 1}</span>
                {step.title}{done[i] && <span className="sr-only"> (done)</span>}
              </h3>
              {open && <p className="mt-1.5">{names(step.todo)}</p>}
              {done[i] && <p className="mt-1.5 text-sm">{names(step.notice)}</p>}
              {open && <Button className="mt-2.5 w-full" onClick={() => doStep(step.edits)}>Do it for me</Button>}
            </li>
          );
        })}
      </ol>
      {current !== -1 && <details className="text-sm"><summary className="font-semibold">Give me a hint</summary><p className="mt-1">{names(lesson.hint)}</p></details>}
      {lesson.fixed && <p className="text-sm text-pencil">{lesson.fixed.note}</p>}
      <div className="flex gap-2">
        <Button className="flex-1" disabled={!canUndo} onClick={() => store.getState().undo()}>Undo</Button>
        <Button className="flex-1" onClick={onReplay}>Replay traffic</Button>
      </div>
      <Button tone="primary" className="w-full" onClick={onNext}>{current === -1 ? "Test my design" : "Test it now"}</Button>
      <p className="text-sm text-pencil">You may solve it your own way. The test measures results, not steps.</p>
    </>
  );
}

function TestIt({ lesson, onBack, onNext }: { lesson: Lesson; onBack: () => void; onNext: () => void }) {
  const design = useSimulator((state) => state.design);
  const { passed, results } = evaluateLesson(lesson, design);
  return (
    <>
      <p>The full scenario was run on your design. {lesson.timeline}</p>
      <ul className="space-y-2">
        {results.map(({ check, value, passed: ok }) => (
          <li key={check.label} className={`rounded-lg p-3 ${ok ? "bg-good-soft" : "bg-danger-soft"}`}>
            <span className="font-semibold">{ok ? "Passed: " : "Failed: "}{check.label}</span>
            <span className="block text-sm tabular-nums">Yours: {MEASURES[check.measure].format(value)}, from {formatClock(check.from)} to {formatClock(check.to)}</span>
          </li>
        ))}
      </ul>
      {passed
        ? <Button tone="primary" className="w-full" onClick={onNext}>See why it worked</Button>
        : <><p>Not there yet. Look at the first failed line: what was happening at that time? If every step is ticked, look for extra lines between parts and remove them.</p><Button tone="primary" className="w-full" onClick={onBack}>Back to the board</Button></>}
    </>
  );
}

function Understand({ lesson, onNext }: { lesson: Lesson; onNext: () => void }) {
  const names = useNames();
  const concept = CONCEPTS.find((item) => item.id === lesson.concept);
  return (
    <>
      <p>{names(lesson.why)}</p>
      <h3>What it costs you</h3>
      <p>{names(lesson.tradeoff)}</p>
      {concept && <p>Go deeper: <Link className="font-semibold text-marker underline underline-offset-2" href={`/concepts/${concept.id}`}>{concept.title}</Link></p>}
      <h3>Services you used</h3>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">{lesson.services.map((id) => <li key={id}><ServiceLink id={id} /></li>)}</ul>
      <Button tone="primary" className="w-full" onClick={onNext}>Check yourself</Button>
    </>
  );
}

function ServiceLink({ id }: { id: string }) {
  return <Link className="font-semibold text-marker underline underline-offset-2" href={`/services/${id}`}>{useFace(id).short}</Link>;
}

function Finish({ lesson, onFinish, next }: { lesson: Lesson; onFinish: () => void; next: Lesson | undefined }) {
  const [correct, setCorrect] = useState(false);
  function finish() {
    setCorrect(true);
    onFinish();
    const finished = finishedLessons.read();
    if (!finished.includes(lesson.id)) finishedLessons.write([...finished, lesson.id]);
  }
  return (
    <>
      <Recall {...lesson.recall} onCorrect={finish} />
      {correct && (next
        ? <Link href={`/learn/${next.id}`} className={buttonClass("primary", "w-full")}>Next: {next.title}</Link>
        : <Link href="/architectures/live-streaming" className={buttonClass("primary", "w-full")}>Explore a full streaming system</Link>)}
      {correct && <Link href="/learn" className={buttonClass("plain", "w-full")}>All lessons</Link>}
    </>
  );
}

const lowerFirst = (text: string) => text[0].toLowerCase() + text.slice(1);
