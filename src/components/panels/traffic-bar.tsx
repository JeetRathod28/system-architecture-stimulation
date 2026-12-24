"use client";

import { useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { TRAFFIC_LABELS, TrafficMark } from "@/components/canvas/traffic-mark";
import { Button, Choice, Slider } from "@/components/ui/controls";
import { TRAFFIC_CLASSES } from "@/engine/types";
import { formatCount, formatDuration, formatMoney, formatPercent, formatRate } from "@/lib/format";

const MIN_LOG = 1;
const MAX_LOG = 7.7;
const toLog = (rate: number) => (rate < 1 ? 0 : Math.log10(rate));
/** Two significant digits, so the slider lands on numbers people can talk about. */
const fromLog = (value: number) => Number((10 ** value).toPrecision(2));

export function TrafficBar({ lockTraffic = false }: { lockTraffic?: boolean }) {
  const store = useSimulatorStore();
  const usersRps = useSimulator((state) => state.sim.traffic.usersRps);
  const botRps = useSimulator((state) => state.sim.traffic.botRps);
  const running = useSimulator((state) => state.running);
  const speed = useSimulator((state) => state.speed);
  const zoneDown = useSimulator((state) => state.sim.zoneDown);
  const regionDown = useSimulator((state) => state.sim.regionDown);
  const spiking = useSimulator((state) => state.sim.spike !== null && state.sim.time < state.sim.spike.until);
  const { send, setTraffic, setRunning, setSpeed, restart } = store.getState();

  return (
    <div className="border-t border-rule bg-paper">
      <Readouts />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3 px-4 pb-3 pt-2">
        <div className="flex items-center gap-2">
          <Button tone="primary" className="w-20" onClick={() => setRunning(!running)}>{running ? "Pause" : "Run"}</Button>
          <Button onClick={() => restart()}>Restart</Button>
          <Choice hideLabel label="Speed" value={speed} options={[1, 2, 4, 10].map((value) => ({ value, label: `${value}×` }))} onChange={setSpeed} />
        </div>
        {!lockTraffic && (
          <>
            <div className="min-w-44 flex-1">
              <Slider label="Users" value={Math.max(MIN_LOG, toLog(usersRps))} min={MIN_LOG} max={MAX_LOG} step={0.05} format={() => formatRate(usersRps)} onChange={(value) => setTraffic({ usersRps: fromLog(value) })} />
            </div>
            <div className="min-w-36 flex-1">
              <Slider label="Bots" value={toLog(botRps)} min={0} max={MAX_LOG} step={0.05} format={() => (botRps === 0 ? "None" : formatRate(botRps))} onChange={(value) => setTraffic({ botRps: value === 0 ? 0 : fromLog(value) })} />
            </div>
          </>
        )}
        <div role="group" aria-label="Break something" className="flex flex-wrap items-center gap-2">
          <Button tone="danger" disabled={spiking} onClick={() => send({ type: "spike", multiplier: 5, seconds: 30 })}>{spiking ? "Spiking…" : "5× spike"}</Button>
          {!lockTraffic && <Button tone="danger" onClick={() => send({ type: "bots", botRps: Math.max(1000, usersRps * 3) })}>Bot attack</Button>}
          <Button tone="danger" aria-pressed={zoneDown} onClick={() => send({ type: "zone", down: !zoneDown })}>{zoneDown ? "Restore zone" : "Lose a zone"}</Button>
          <Button tone="danger" aria-pressed={regionDown} onClick={() => send({ type: "region", down: !regionDown })}>{regionDown ? "Restore region A" : "Lose region A"}</Button>
        </div>
      </div>
    </div>
  );
}

export function Readouts({ compact = false }: { compact?: boolean }) {
  const metrics = useSimulator((state) => state.metrics);
  const history = useSimulator((state) => state.successHistory);
  if (!metrics) return <div className="h-14" />;
  const { successRate } = metrics;
  const isQuiet = metrics.users.offered === 0;
  const tone = isQuiet ? "" : successRate >= 0.99 ? "text-good" : successRate >= 0.9 ? "text-warn" : "text-danger";
  return (
    <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-rule px-4 py-2 text-sm">
      <div className="flex items-center gap-3">
        <Figure label="Successful requests" value={isQuiet ? "No traffic" : formatPercent(successRate)} tone={tone} />
        <Sparkline values={history} />
      </div>
      <Figure label="Response, average" value={formatDuration(metrics.latency)} />
      <Figure label="Slowest 5% (estimate)" value={formatDuration(metrics.p95)} />
      {(metrics.backlog >= 1 || !compact) && <Figure label="Waiting in line" value={formatCount(metrics.backlog)} />}
      {metrics.bots.offered > 0 && <Figure label="Bots blocked" value={formatPercent(metrics.bots.blocked / metrics.bots.offered)} />}
      <Figure label="Cost per hour (example)" value={formatMoney(metrics.hourlyCost)} />
    </dl>
  );
}

function Figure({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="min-w-18">
      <dt className="text-xs text-pencil">{label}</dt>
      <dd className={`text-lg font-bold leading-tight tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <svg width={96} height={28} aria-hidden />;
  const points = values.map((value, i) => `${(i / (values.length - 1)) * 94 + 1},${25 - value * 22}`).join(" ");
  return (
    <svg width={96} height={28} role="img" aria-label="Success rate over the last moments">
      <line x1={0} x2={96} y1={3} y2={3} className="stroke-rule" />
      <polyline points={points} fill="none" strokeWidth={2} strokeLinejoin="round" className="stroke-ink" />
    </svg>
  );
}

export function Legend() {
  return (
    <ul aria-label="Moving marks" className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {TRAFFIC_CLASSES.map((traffic) => (
        <li key={traffic} className="flex items-center gap-1.5">
          <svg width={14} height={14} viewBox="-7 -7 14 14" aria-hidden><TrafficMark traffic={traffic} /></svg>
          {TRAFFIC_LABELS[traffic]}
        </li>
      ))}
    </ul>
  );
}
