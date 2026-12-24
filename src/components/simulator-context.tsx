"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { createSimulator, type SimulatorOptions, type SimulatorState, type SimulatorStore } from "@/store/simulator";

const SimulatorContext = createContext<SimulatorStore | null>(null);
const FRAME_MS = 250;

/** Give either the options for a new simulator, or one that already exists. */
export function SimulatorProvider({ children, ...source }: { children: ReactNode } & ({ options: SimulatorOptions } | { store: SimulatorStore })) {
  const [store] = useState(() => ("store" in source ? source.store : createSimulator(source.options)));

  useEffect(() => {
    // Show real numbers straight away instead of an empty first frame.
    if (!store.getState().metrics) store.getState().advance(FRAME_MS / 1000);
    const timer = setInterval(() => {
      const { running, speed, advance } = store.getState();
      if (running && !document.hidden) advance((FRAME_MS / 1000) * speed);
    }, FRAME_MS);
    return () => clearInterval(timer);
  }, [store]);

  return <SimulatorContext value={store}>{children}</SimulatorContext>;
}

export function useSimulatorStore(): SimulatorStore {
  const store = use(SimulatorContext);
  if (!store) throw new Error("This component must be inside a SimulatorProvider");
  return store;
}

export function useSimulator<T>(selector: (state: SimulatorState) => T): T {
  return useStore(useSimulatorStore(), selector);
}
