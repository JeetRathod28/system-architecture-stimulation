"use client";

import { Board } from "@/components/canvas/board";
import { useApplyFix, useFindings } from "@/components/panels/coach";
import { Legend, Readouts } from "@/components/panels/traffic-bar";
import { SimulatorProvider, useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { Button } from "@/components/ui/controls";
import { HOME_DESIGN } from "@/content/architectures";
import { arrange } from "@/design/build";
import { formatRate } from "@/lib/format";

const START_RPS = 150;
const MOST_RPS = 200_000;

export function LiveHero() {
  return (
    <SimulatorProvider options={{ design: HOME_DESIGN, traffic: { usersRps: START_RPS, botRps: 0 } }}>
      <section aria-label="Live system" className="border-y border-rule bg-paper">
        <div className="relative h-[26rem]"><Board editable={false} /><div className="pointer-events-none absolute bottom-2 left-3"><Legend /></div></div>
        <Controls />
        <Readouts compact />
      </section>
    </SimulatorProvider>
  );
}

function Controls() {
  const store = useSimulatorStore();
  const users = useSimulator((state) => state.sim.traffic.usersRps);
  const bots = useSimulator((state) => state.sim.traffic.botRps);
  const problem = useFindings().find((finding) => finding.severity !== "tip" && finding.fixes.length > 0);
  const applyFix = useApplyFix();

  return (
    <div className="grid items-center gap-x-8 gap-y-3 border-y border-rule bg-board px-5 py-4 lg:grid-cols-[auto_1fr]">
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={users >= MOST_RPS} onClick={() => store.getState().send({ type: "traffic", usersRps: Math.min(MOST_RPS, users * 3) })}>Send 3× more people</Button>
        <Button tone="danger" onClick={() => store.getState().send({ type: "bots", botRps: bots > 0 ? 0 : users * 4 })}>{bots > 0 ? "Stop the bots" : "Send bots"}</Button>
        <Button onClick={() => store.getState().load(HOME_DESIGN, { usersRps: START_RPS, botRps: 0 })}>Reset</Button>
        <span className="text-sm tabular-nums">Now {formatRate(users)}</span>
      </div>
      <div aria-live="polite" className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 lg:justify-end">
        {problem ? (
          <>
            <p className="font-bold">{problem.title}.</p>
            <Button tone="primary" onClick={() => { applyFix(problem.fixes[0]); store.getState().edit(arrange); }}>{problem.fixes[0].label}</Button>
          </>
        ) : <p>All healthy. Add more people.</p>}
      </div>
    </div>
  );
}
