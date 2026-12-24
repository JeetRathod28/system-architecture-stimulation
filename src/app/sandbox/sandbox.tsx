"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { SimulatorProvider, useSimulatorStore } from "@/components/simulator-context";
import { Button } from "@/components/ui/controls";
import { Workbench } from "@/components/workbench";
import { build } from "@/design/build";
import { readStored, writeStored } from "@/lib/storage";
import { autosave } from "@/store/autosave";
import { MAX_FILE_BYTES, parseFile, serialise } from "@/store/files";

export const STORAGE_KEY = "sds:sandbox";

const starter = build({ users: "users", app: "ec2", db: "rds" }, "users > app > db");
const options = { design: starter, traffic: { usersRps: 200, botRps: 0 } };

/** Work that could not be reopened is kept here instead of being overwritten. */
const BACKUP_KEY = "sds:sandbox-backup";

export function Sandbox() {
  return (
    <SimulatorProvider options={options}>
      <Workbench tools={<FileTools />} />
    </SimulatorProvider>
  );
}

function FileTools() {
  const store = useSimulatorStore();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const restored = useRef(false);

  useEffect(() => {
    // Next.js keeps this page while another one is open and runs this again on return. The board is then newer than the saved copy.
    if (!restored.current) {
      restored.current = true;
      const saved = readStored(STORAGE_KEY);
      const result = saved ? parseFile(saved) : null;
      if (result?.ok) store.getState().load(result.value.design, result.value.traffic);
      if (saved && result && !result.ok) {
        writeStored(BACKUP_KEY, saved);
        setTimeout(() => setError(`Your saved design could not be reopened, so this is a new one. ${result.error}`), 0);
      }
    }
    const saver = autosave(store, (text) => writeStored(STORAGE_KEY, text));
    // Closing or reloading the tab does not run the cleanup below.
    window.addEventListener("pagehide", saver.flush);
    return () => {
      window.removeEventListener("pagehide", saver.flush);
      saver.stop();
    };
  }, [store]);

  function exportFile() {
    const { design, sim } = store.getState();
    const url = URL.createObjectURL(new Blob([serialise({ design, traffic: sim.traffic })], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "system-design.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) return setError("This file is too large to be a saved design.");
    const result = parseFile(await file.text());
    if (!result.ok) return setError(result.error);
    setError(null);
    store.getState().load(result.value.design, result.value.traffic, { canUndo: true });
  }

  function startOver() {
    // An ordinary edit, so Undo brings the old design back.
    store.getState().edit(() => starter);
  }

  return (
    <>
      <Button onClick={exportFile}>Export</Button>
      <Button onClick={() => input.current?.click()}>Import</Button>
      <Button onClick={startOver}>Start over</Button>
      <input ref={input} type="file" accept="application/json,.json" aria-label="Import a saved design" className="hidden" onChange={importFile} />
      {error && (
        <p role="alert" className="flex w-full max-w-md items-start gap-3 rounded-lg bg-danger-soft p-3 text-sm">
          {error}
          <button type="button" className="font-semibold underline" onClick={() => setError(null)}>Close</button>
        </p>
      )}
    </>
  );
}
