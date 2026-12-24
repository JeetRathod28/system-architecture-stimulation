"use client";

import { useState } from "react";
import { SimulatorProvider, useSimulatorStore } from "@/components/simulator-context";
import { Button } from "@/components/ui/controls";
import { useNames } from "@/components/ui/service-logo";
import { Workbench } from "@/components/workbench";
import { findArchitecture, type Architecture } from "@/content/architectures";

export function ArchitectureView({ id }: { id: string }) {
  const architecture = findArchitecture(id);
  if (!architecture) return null;
  return (
    <SimulatorProvider options={{ design: architecture.design, traffic: architecture.traffic }}>
      <Workbench guide={<Tour architecture={architecture} />} guideName="Tour" />
    </SimulatorProvider>
  );
}

function Tour({ architecture }: { architecture: Architecture }) {
  const store = useSimulatorStore();
  const names = useNames();
  const [stop, setStop] = useState(-1);
  const [watch, setWatch] = useState<{ label: string; text: string } | null>(null);
  const { tour, experiments } = architecture;

  function visit(index: number) {
    setStop(index);
    store.getState().visit(tour[index].part);
  }

  return (
    <div className="space-y-5 p-4 text-[15px] leading-relaxed">
      <div>
        <h1 className="text-xl leading-tight">{architecture.name}</h1>
        <p className="mt-1">{architecture.summary}</p>
        <p className="mt-2"><strong>Good for:</strong> {architecture.goodFor}</p>
        <p className="mt-1"><strong>Painful when:</strong> {architecture.painful}</p>
      </div>
      <section>
        <h2 className="text-base">Follow a request</h2>
        <ol className="mt-2 space-y-1">
          {tour.map((item, i) => (
            <li key={item.part}>
              <button type="button" aria-expanded={i === stop} onClick={() => visit(i)} className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left font-semibold leading-snug hover:bg-marker-soft aria-expanded:bg-marker-soft">
                <span aria-hidden className="grid size-5.5 shrink-0 place-items-center rounded-full bg-ink text-xs text-white">{i + 1}</span>{item.title}
              </button>
              {i === stop && <p className="px-2 pb-2 pl-10">{names(item.text)}</p>}
            </li>
          ))}
        </ol>
        {stop < tour.length - 1 && <Button tone="primary" className="mt-2 w-full" onClick={() => visit(stop + 1)}>{stop === -1 ? "Start the tour" : "Next stop"}</Button>}
      </section>
      <section>
        <h2 className="text-base">Now try to break it</h2>
        <div className="mt-2 space-y-2">
          {experiments.map((experiment) => (
            <Button key={experiment.label} className="w-full" aria-pressed={watch?.label === experiment.label} onClick={() => { store.getState().restart(architecture.traffic); store.getState().setRunning(true); experiment.events.forEach((event) => store.getState().send(event)); setWatch({ label: experiment.label, text: experiment.watch }); }}>{experiment.label}</Button>
          ))}
        </div>
        <p aria-live="polite" className={watch ? "mt-3 rounded-lg bg-board p-3" : "sr-only"}>{watch && <><strong>Watch for this:</strong> {names(watch.text)}</>}</p>
        {watch && <Button className="mt-2 w-full" onClick={() => { store.getState().restart(architecture.traffic); setWatch(null); }}>Back to normal</Button>}
      </section>
    </div>
  );
}
