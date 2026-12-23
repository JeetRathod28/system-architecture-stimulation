"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Board } from "@/components/canvas/board";
import { Coach } from "@/components/panels/coach";
import { Inspector } from "@/components/panels/inspector";
import { Palette } from "@/components/panels/palette";
import { Legend, TrafficBar } from "@/components/panels/traffic-bar";
import { useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { Button } from "@/components/ui/controls";
import { arrange } from "@/design/build";
import { useMediaQuery } from "@/lib/preferences";

const MESSAGE_MS = 5000;

/** Board, parts, settings, coach and traffic controls. Lessons and architectures add their own guide on the left. */
export function Workbench({ guide, guideName, tools, lockTraffic, hideCoach }: {
  guide?: ReactNode; guideName?: string; tools?: ReactNode; lockTraffic?: boolean; hideCoach?: boolean;
}) {
  const [tab, setTab] = useState<"guide" | "parts">(guide ? "guide" : "parts");
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const editable = useMediaQuery("(min-width: 1024px)");

  const say = useCallback((text: string) => {
    clearTimeout(timer.current);
    setMessage(text);
    timer.current = setTimeout(() => setMessage(null), MESSAGE_MS);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const tabClass = "flex-1 border-b-3 border-transparent py-2.5 text-sm font-semibold text-pencil hover:text-ink aria-selected:border-marker aria-selected:text-ink";
  return (
    <div className="flex flex-col lg:grid lg:h-[calc(100dvh-3.5rem)] lg:grid-cols-[19rem_minmax(0,1fr)_20rem]">
      <aside className={`relative min-h-0 flex-col border-rule bg-paper lg:flex lg:border-r ${guide ? "flex" : "hidden"} ${guide ? "xl:w-auto" : ""}`}>
        {guide && (
          <div role="tablist" aria-label="Left panel" className="hidden border-b border-rule lg:flex">
            <button type="button" role="tab" aria-selected={tab === "guide"} className={tabClass} onClick={() => setTab("guide")}>{guideName}</button>
            <button type="button" role="tab" aria-selected={tab === "parts"} className={tabClass} onClick={() => setTab("parts")}>Parts</button>
          </div>
        )}
        {/* The guide stays mounted while Parts is open, so a lesson never loses its place. */}
        {guide && <div hidden={tab !== "guide" && editable} className="relative min-h-0 flex-1 overflow-y-auto">{guide}</div>}
        {editable && <div hidden={guide !== undefined && tab === "guide"} className="relative min-h-0 flex-1 overflow-y-auto"><Palette /></div>}
      </aside>

      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="relative h-[60vh] min-h-80 lg:h-auto lg:flex-1">
          <Board editable={editable} onProblem={say} />
          <div className="absolute left-3 top-3 hidden flex-wrap gap-2 lg:flex">
            <EditTools />
            {tools}
          </div>
          <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-board/90 px-1"><Legend /></div>
          <p role="status" className={message ? "absolute inset-x-0 bottom-4 mx-auto w-fit max-w-md rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white" : "sr-only"}>{message}</p>
        </div>
        <TrafficBar lockTraffic={lockTraffic} />
        {!editable && <p className="border-b border-rule bg-board px-4 py-2 text-sm">You can watch and break this system here. To drag and edit parts, open it on a larger screen.</p>}
      </div>

      <aside className="relative min-h-0 overflow-y-auto border-rule bg-paper lg:border-l">
        {editable && <Inspector />}
        {!hideCoach && <Coach />}
        <p className="p-4 text-xs leading-snug text-pencil">Not affiliated with AWS. Speeds, limits and prices are simplified teaching values.</p>
      </aside>
    </div>
  );
}

function EditTools() {
  const store = useSimulatorStore();
  const canUndo = useSimulator((state) => state.past.length > 0);
  const canRedo = useSimulator((state) => state.future.length > 0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest("input:not([type=range]):not([type=checkbox]), textarea, select");
      if (typing || !(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      event.preventDefault();
      if (key === "y" || event.shiftKey) store.getState().redo();
      else store.getState().undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store]);

  return (
    <>
      <Button disabled={!canUndo} onClick={() => store.getState().undo()}>Undo</Button>
      <Button disabled={!canRedo} onClick={() => store.getState().redo()}>Redo</Button>
      <Button onClick={() => store.getState().edit(arrange)}>Tidy up</Button>
    </>
  );
}
