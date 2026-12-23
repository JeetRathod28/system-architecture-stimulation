"use client";

import Link from "next/link";
import { useState } from "react";
import { useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { Button, Choice, Panel, Slider, Stepper, Toggle } from "@/components/ui/controls";
import { ServiceLogo } from "@/components/ui/service-logo";
import { getService } from "@/content/services";
import { connect, linkProblem, patchLink, patchPart } from "@/design/edits";
import { LIMITS } from "@/engine/defaults";
import { formatDuration, formatPercent, formatRate } from "@/lib/format";
import { skinPreference } from "@/lib/preferences";
import type { Design, LinkCarries, Part, PartConfig, PartKind } from "@/engine/types";

const percent = (value: number) => `${Math.round(value * 100)}%`;
const LOG_LIMIT_MAX = 7;

type Field = (props: { config: PartConfig; set: (patch: Partial<PartConfig>) => void }) => React.ReactNode;

const share = (key: keyof PartConfig & ("hitRate" | "apiHitRate" | "hotKey" | "strictness" | "writeShare" | "mediaShare"), label: string, help: string): Field =>
  function ShareField({ config, set }) {
    return <Slider label={label} help={help} value={config[key]} min={LIMITS[key].min} max={LIMITS[key].max} step={0.01} format={percent} onChange={(value) => set({ [key]: value })} />;
  };

const amount = (key: keyof PartConfig & ("instances" | "replicas" | "shards" | "partitions" | "retries" | "minInstances" | "maxInstances"), label: string, help: string): Field =>
  function AmountField({ config, set }) {
    return <Stepper label={label} help={help} value={config[key]} min={LIMITS[key].min} max={LIMITS[key].max} step={config[key] >= 100 ? 50 : config[key] >= 20 ? 5 : 1} onChange={(value) => set({ [key]: value })} />;
  };

const size: Field = ({ config, set }) => (
  <Choice label="Server size" value={config.size} options={[1, 2, 4, 8].map((value) => ({ value, label: `${value}×` }))} onChange={(value) => set({ size: value })} />
);
const zones: Field = ({ config, set }) => (
  <Choice label="Zones" value={config.zones} options={[1, 2, 3].map((value) => ({ value, label: String(value) }))} onChange={(value) => set({ zones: value })} />
);
const region: Field = ({ config, set }) => (
  <Choice label="Region" value={config.region} options={[{ value: 1, label: "A" }, { value: 2, label: "B" }]} onChange={(value) => set({ region: value })} />
);
const breaker: Field = ({ config, set }) => (
  <Toggle label="Circuit breaker" help="Stop calling a failing part for 10 seconds so it can recover." checked={config.breaker} onChange={(value) => set({ breaker: value })} />
);
const autoScale: Field = ({ config, set }) => (
  <>
    <Toggle label="Auto scaling" help={`Aims for 60% busy. A new server takes ${config.bootSeconds} s to start.`} checked={config.autoScale} onChange={(value) => set({ autoScale: value, minInstances: Math.min(config.instances, config.maxInstances) })} />
    {config.autoScale && (
      <div className="space-y-3 border-l-2 border-rule pl-3">
        <Stepper label="At least" value={config.minInstances} min={1} max={config.maxInstances} onChange={(value) => set({ minInstances: value })} />
        <Stepper label="At most" value={config.maxInstances} min={config.minInstances} max={LIMITS.maxInstances.max} step={config.maxInstances >= 20 ? 10 : 1} onChange={(value) => set({ maxInstances: value })} />
      </div>
    )}
  </>
);
const servers: Field = (props) => (props.config.autoScale ? null : amount("instances", "Servers", "More copies share the work.")(props));
const writeBoth: Field = ({ config, set }) => (
  <Toggle label="Also write to the database" help="Used only when this part also sends to a queue or stream." checked={config.writeBoth} onChange={(value) => set({ writeBoth: value })} />
);
const rateLimit: Field = ({ config, set }) => (
  <Slider label="Request limit" help="Extra requests are refused. Bots hit the limit first." value={config.rateLimit === 0 ? LOG_LIMIT_MAX : Math.log10(config.rateLimit)} min={1} max={LOG_LIMIT_MAX} step={0.05}
    format={(value) => (value >= LOG_LIMIT_MAX ? "No limit" : formatRate(10 ** value))} onChange={(value) => set({ rateLimit: value >= LOG_LIMIT_MAX ? 0 : Math.round(10 ** value) })} />
);
const retries = amount("retries", "Retries", "Extra tries after a failed call. Each one adds load.");
const strictness = share("strictness", "Bot rules", "Above 70%, real people start to be blocked too.");

const FIELDS: Record<PartKind, Field[]> = {
  client: [share("writeShare", "Writes", "Share of requests that change data."), share("mediaShare", "Images and video", "Share of requests for files."), retries],
  router: [region],
  shield: [strictness, rateLimit],
  cdn: [share("hitRate", "File hit rate", "Files answered at the edge."), share("apiHitRate", "Data hit rate", "Reads that may be answered at the edge.")],
  balancer: [region],
  gateway: [strictness, rateLimit, retries, breaker],
  service: [servers, size, autoScale, zones, region, retries, breaker, writeBoth],
  function: [amount("maxInstances", "Most copies at once", "Each copy handles one request at a time."), retries, breaker, writeBoth, region],
  worker: [servers, size, autoScale, zones, region],
  cache: [share("hitRate", "Hit rate", "Reads answered from memory."), amount("instances", "Nodes", "Copies of the cache."), zones, region],
  database: [size, amount("replicas", "Read replicas", "Copies that share the reading."), amount("shards", "Shards", "Split the data so writes are shared."), share("hotKey", "Hot key", "Share of traffic aimed at one single item."), zones, region],
  storage: [region],
  queue: [region],
  topic: [region],
  stream: [amount("partitions", "Partitions", "Each feeds one consumer at a time."), region],
};

export function Inspector() {
  const selection = useSimulator((state) => state.selection);
  const design = useSimulator((state) => state.design);
  if (selection?.type === "part") {
    const part = design.parts.find((item) => item.id === selection.id);
    if (part) return <PartInspector key={part.id} part={part} design={design} />;
  }
  if (selection?.type === "link") return <LinkInspector linkId={selection.id} design={design} />;
  return (
    <Panel title="Nothing selected">
      <p className="text-sm text-pencil">Click a part to change its settings, or drag between the blue dots to connect two parts.</p>
    </Panel>
  );
}

function PartInspector({ part, design }: { part: Part; design: Design }) {
  const store = useSimulatorStore();
  const skin = skinPreference.use();
  const service = getService(part.service);
  const metrics = useSimulator((state) => state.metrics?.parts[part.id]);
  const failed = useSimulator((state) => state.sim.parts[part.id]?.failed ?? 0);
  const canFail = ["service", "worker", "cache", "database"].includes(part.kind);
  const set = (patch: Partial<PartConfig>) => store.getState().edit((d) => patchPart(d, part.id, patch), `${part.id}.${Object.keys(patch).join()}`);

  return (
    <>
      <section className="border-b border-rule p-4">
        <div className="flex items-center gap-3">
          <ServiceLogo service={part.service} size={48} />
          <h2 className="text-lg leading-tight">{service[skin].name}</h2>
        </div>
        {service.lore && (
          <>
            <p className="mt-3 text-sm leading-snug">{service.lore.solves}</p>
            <Link href={`/services/${service.id}`} className="mt-1 inline-block text-sm font-semibold text-marker underline underline-offset-2">How it works</Link>
          </>
        )}
        {metrics && (
          <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
            <Reading label="Handled" value={formatRate(metrics.handled)} />
            <Reading label="Response" value={formatDuration(metrics.latency)} />
            <Reading label="Success" value={formatPercent(metrics.success)} />
          </dl>
        )}
      </section>
      <section className="space-y-4 border-b border-rule p-4" aria-label="Settings">
        {FIELDS[part.kind].map((Field, i) => <Field key={i} config={part.config} set={set} />)}
        <Connections part={part} design={design} />
        <div className="flex flex-wrap gap-2 pt-1">
          {canFail && failed === 0 && <Button tone="danger" onClick={() => store.getState().send({ type: "fail", partId: part.id, count: 1 })}>Kill one</Button>}
          {failed > 0 && <Button tone="primary" onClick={() => store.getState().send({ type: "repair", partId: part.id })}>Repair</Button>}
          <Button tone="danger" onClick={() => store.getState().remove(part.id)}>Remove</Button>
        </div>
      </section>
    </>
  );
}

function Reading({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-pencil">{label}</dt>
      <dd className="font-bold tabular-nums">{value}</dd>
    </div>
  );
}

/** Lets keyboard users connect parts without dragging. */
function Connections({ part, design }: { part: Part; design: Design }) {
  const store = useSimulatorStore();
  const skin = skinPreference.use();
  const [target, setTarget] = useState("");
  const options = design.parts.filter((other) => linkProblem(design, part.id, other.id) === null);
  if (options.length === 0) return null;
  const chosen = options.some((option) => option.id === target) ? target : "";
  return (
    <div className="flex items-end gap-2">
      <label className="min-w-0 flex-1 text-sm font-semibold">
        Connect to
        <select value={chosen} onChange={(event) => setTarget(event.target.value)} className="mt-1 block w-full rounded-lg bg-paper px-2 py-1.5 font-normal ring-1 ring-inset ring-rule">
          <option value="">Choose a part</option>
          {options.map((option) => <option key={option.id} value={option.id}>{getService(option.service)[skin].short} ({option.id})</option>)}
        </select>
      </label>
      <Button disabled={!chosen} onClick={() => { store.getState().edit((d) => connect(d, part.id, chosen)); setTarget(""); }}>Connect</Button>
    </div>
  );
}

function LinkInspector({ linkId, design }: { linkId: string; design: Design }) {
  const store = useSimulatorStore();
  const skin = skinPreference.use();
  const link = design.links.find((item) => item.id === linkId);
  if (!link) return null;
  const nameOf = (id: string) => getService(design.parts.find((part) => part.id === id)!.service)[skin].short;
  const callsPerRequest = ["service", "function", "worker"].includes(design.parts.find((part) => part.id === link.source)!.kind);
  return (
    <Panel title={`${nameOf(link.source)} to ${nameOf(link.target)}`}>
      <div className="space-y-4">
        <Choice<LinkCarries> label="Carries" value={link.carries} options={[{ value: "all", label: "All" }, { value: "read", label: "Reads" }, { value: "write", label: "Writes" }, { value: "media", label: "Files" }]} onChange={(carries) => store.getState().edit((d) => patchLink(d, link.id, { carries }))} />
        <Stepper label={callsPerRequest ? "Calls per request" : "Weight"} help={callsPerRequest ? "Only matters when calling another service." : "A target with weight 2 gets twice the traffic of one with weight 1."} value={link.weight} min={0} max={100} onChange={(weight) => store.getState().edit((d) => patchLink(d, link.id, { weight }), `${link.id}.weight`)} />
        <Button tone="danger" onClick={() => store.getState().removeLink(link.id)}>Remove connection</Button>
      </div>
    </Panel>
  );
}
