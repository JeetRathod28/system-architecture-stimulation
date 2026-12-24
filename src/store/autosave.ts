import { serialise } from "./files";
import type { SimulatorStore } from "./simulator";

const SAVE_DELAY_MS = 600;

/** Saves shortly after a change. `flush` and `stop` save a waiting change at once, so leaving early loses nothing. */
export function autosave(store: SimulatorStore, save: (text: string) => void): { flush: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function flush() {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    const { design, sim } = store.getState();
    save(serialise({ design, traffic: sim.traffic }));
  }
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.design === previous.design && state.sim.traffic === previous.sim.traffic) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY_MS);
  });
  return {
    flush,
    stop: () => {
      flush();
      unsubscribe();
    },
  };
}
