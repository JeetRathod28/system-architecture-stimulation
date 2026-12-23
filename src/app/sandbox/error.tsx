"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/controls";
import { STORAGE_KEY } from "./sandbox";

/** A saved design that breaks the page would break it again on every visit, so offer a way out. */
export default function SandboxError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);

  function startFresh() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage is blocked, so there is no saved design to remove.
    }
    retry();
  }
  return (
    <main className="mx-auto max-w-2xl px-5 py-20">
      <h1 className="text-4xl">The sandbox stopped working</h1>
      <p className="mt-3 text-lg">Try again first. If it stops again, your saved design is probably the cause. Starting fresh deletes that design from this browser.</p>
      <div className="mt-5 flex gap-2">
        <Button tone="primary" onClick={retry}>Try again</Button>
        <Button tone="danger" onClick={startFresh}>Delete it and start fresh</Button>
      </div>
    </main>
  );
}
