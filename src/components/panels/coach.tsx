"use client";

import { useMemo } from "react";
import { useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { Button, Panel } from "@/components/ui/controls";
import { getService } from "@/content/services";
import { applyEdits } from "@/design/edits";
import { diagnose, type Finding, type Fix } from "@/engine/diagnose";
import { hintsPreference, skinPreference } from "@/lib/preferences";

const MAX_SHOWN = 3;
const STYLE: Record<Finding["severity"], { box: string; label: string }> = {
  critical: { box: "border-danger bg-danger-soft", label: "Failing now" },
  warning: { box: "border-warn-fill bg-warn-soft", label: "Watch this" },
  tip: { box: "border-rule bg-board", label: "Could be better" },
};

export function useFindings(): Finding[] {
  const design = useSimulator((state) => state.design);
  const metrics = useSimulator((state) => state.steadyMetrics);
  const skin = skinPreference.use();
  return useMemo(() => (metrics ? diagnose(design, metrics, (part) => getService(part.service)[skin].short) : []), [design, metrics, skin]);
}

export function useApplyFix() {
  const store = useSimulatorStore();
  return (fix: Fix) => {
    if (fix.edits.length > 0) store.getState().edit((design) => applyEdits(design, fix.edits));
    fix.events?.forEach((event) => store.getState().send(event));
  };
}

export function Coach() {
  const hints = hintsPreference.use();
  const findings = useFindings();
  const applyFix = useApplyFix();
  const store = useSimulatorStore();
  const isQuiet = useSimulator((state) => state.steadyMetrics?.users.offered === 0);

  return (
    <Panel title="Coach" action={<button type="button" aria-pressed={!hints} onClick={() => hintsPreference.write(!hints)} className="text-sm font-semibold text-marker underline underline-offset-2">{hints ? "Hide hints" : "Show hints"}</button>}>
      {!hints && <p className="text-sm text-pencil">Hints are off. Read the board: which part turned red first, and what feeds it?</p>}
      {hints && findings.length === 0 && <p className="text-sm">{isQuiet ? "Nobody is visiting yet. Add Users from the parts list and connect them to the first part." : "Everything is healthy. Raise the traffic or break something to see what gives way first."}</p>}
      {hints && (
        <ul className="space-y-3">
          {findings.slice(0, MAX_SHOWN).map((finding) => (
            <li key={finding.id} className={`rounded-lg border-l-4 p-3 ${STYLE[finding.severity].box}`}>
              <p className="text-xs font-semibold text-pencil">{STYLE[finding.severity].label}</p>
              <h3 className="leading-snug">
                {finding.partId ? <button type="button" className="text-left hover:underline" onClick={() => store.getState().select({ type: "part", id: finding.partId! })}>{finding.title}</button> : finding.title}
              </h3>
              <p className="mt-1 text-sm leading-snug tabular-nums">{finding.evidence}</p>
              <details className="mt-1 text-sm" open={finding.severity === "critical"}>
                <summary className="font-semibold">Why this happens</summary>
                <p className="mt-1 leading-snug">{finding.why}</p>
              </details>
              {finding.fixes.map((fix) => (
                <div key={fix.label} className="mt-2.5">
                  <Button className="w-full text-left" onClick={() => applyFix(fix)}>{fix.label}</Button>
                  <p className="mt-0.5 text-xs leading-snug text-pencil">{fix.tradeoff}</p>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
