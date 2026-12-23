"use client";

import { useState } from "react";
import { Board } from "@/components/canvas/board";
import { Legend, Readouts } from "@/components/panels/traffic-bar";
import { SimulatorProvider, useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { Button } from "@/components/ui/controls";
import { DEMOS, type Demo } from "@/content/demos";

export function ServiceDemo({ id, name }: { id: string; name: string }) {
  const demo = DEMOS[id];
  if (!demo) return null;
  return demo.type === "simulation" ? <SimulationDemo demo={demo} name={name} /> : <StoryDemo demo={demo} name={name} />;
}

function SimulationDemo({ demo, name }: { demo: Extract<Demo, { type: "simulation" }>; name: string }) {
  const [round, setRound] = useState(0);
  const sides = [{ title: `Without ${name}`, ...demo.without }, { title: `With ${name}`, ...demo.with }];
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Legend />
        <Button onClick={() => setRound(round + 1)}>Play again</Button>
      </div>
      <div className="mt-3 grid gap-5 lg:grid-cols-2">
        {sides.map((side) => (
          <section key={`${side.title}-${round}`} className="overflow-hidden rounded-xl border border-rule bg-paper">
            <h3 className="px-4 pt-3 text-lg">{side.title}</h3>
            <p className="px-4 pb-3">{side.caption}</p>
            <SimulatorProvider options={{ design: side.design, traffic: demo.traffic, schedule: demo.schedule }}>
              <div className="h-72 border-y border-rule"><Board editable={false} /></div>
              <Readouts compact />
              <PauseButton />
            </SimulatorProvider>
          </section>
        ))}
      </div>
      <p className="mt-4 max-w-[70ch] text-lg leading-relaxed">{demo.notice}</p>
    </div>
  );
}

function PauseButton() {
  const store = useSimulatorStore();
  const running = useSimulator((state) => state.running);
  return <div className="px-4 py-2"><Button onClick={() => store.getState().setRunning(!running)}>{running ? "Pause" : "Run"}</Button></div>;
}

function StoryDemo({ demo, name }: { demo: Extract<Demo, { type: "story" }>; name: string }) {
  const [step, setStep] = useState(0);
  const lastStep = demo.without.length - 1;
  const sides = [{ title: `Without ${name}`, lines: demo.without, mark: "bg-danger" }, { title: `With ${name}`, lines: demo.with, mark: "bg-good" }];
  return (
    <div>
      <div className="grid gap-5 md:grid-cols-2">
        {sides.map(({ title, lines, mark }) => (
          <section key={title} className="rounded-xl border border-rule bg-paper p-5">
            <h3 className="text-lg">{title}</h3>
            <ol aria-live="polite" className="mt-3 space-y-2.5">
              {lines.map((line, i) => (
                <li key={line} aria-hidden={i > step} className={`flex items-start gap-3 leading-snug transition-opacity duration-300 ${i > step ? "opacity-0" : ""}`}>
                  <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full text-sm font-bold text-white ${i === lastStep ? mark : "bg-ink"}`}>{i + 1}</span>
                  <span className={i === step ? "font-bold" : ""}>{line}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        <Button disabled={step === 0} onClick={() => setStep(0)}>Start again</Button>
        <Button tone="primary" disabled={step === lastStep} onClick={() => setStep(step + 1)}>Next step</Button>
      </div>
      <p className="mt-4 max-w-[70ch] text-lg leading-relaxed">{demo.notice}</p>
    </div>
  );
}
