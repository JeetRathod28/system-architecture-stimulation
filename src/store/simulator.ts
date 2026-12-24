import { createStore } from "zustand/vanilla";
import { removeParts } from "@/design/edits";
import { applyEvent, createState, step, syncState } from "@/engine/simulate";
import type { Design, Metrics, SimEvent, SimState, Traffic } from "@/engine/types";

export const TICK_SECONDS = 0.25;
const HISTORY_LENGTH = 120;
const UNDO_LIMIT = 100;
const MERGE_WINDOW_MS = 800;

export interface ScheduledEvent {
  at: number;
  event: SimEvent;
}

export type Selection = { type: "part" | "link"; id: string };

export interface SimulatorOptions {
  design: Design;
  traffic: Traffic;
  schedule?: ScheduledEvent[];
  running?: boolean;
  speed?: number;
  /** Applied after every edit. Lessons use it to keep some settings fixed. */
  constrain?: (design: Design) => Design;
}

export interface SimulatorState {
  design: Design;
  sim: SimState;
  metrics: Metrics | null;
  /** Refreshed once per simulated second, so advice does not flicker. */
  steadyMetrics: Metrics | null;
  successHistory: number[];
  selection: Selection | null;
  /** The part a tour is showing. A new object each time, so visiting the same part twice still moves the view. */
  focus: { partId: string } | null;
  running: boolean;
  speed: number;
  past: Design[];
  future: Design[];
  /** Edits sharing a merge key in quick succession, like a slider drag, become one undo step. */
  edit: (change: (design: Design) => Design, mergeKey?: string) => void;
  remove: (partId: string) => void;
  removeLink: (linkId: string) => void;
  undo: () => void;
  redo: () => void;
  select: (selection: Selection | null) => void;
  /** Selects a part and brings it into view. */
  visit: (partId: string) => void;
  send: (event: SimEvent) => void;
  /** The traffic a restart begins with. Attacks and spikes are events, so a restart ends them. */
  setTraffic: (change: Partial<Traffic>) => void;
  setRunning: (running: boolean) => void;
  setSpeed: (speed: number) => void;
  advance: (seconds: number) => void;
  restart: (traffic?: Traffic) => void;
  load: (design: Design, traffic: Traffic, options?: { canUndo?: boolean }) => void;
}

export type SimulatorStore = ReturnType<typeof createSimulator>;

export function createSimulator({ design, traffic, schedule = [], running = true, speed = 2, constrain = (d) => d }: SimulatorOptions) {
  let startTraffic = traffic;
  let lastMerge = { key: "", at: 0 };

  return createStore<SimulatorState>((set, get) => {
    const stillThere = (next: Design, selection: Selection | null) => {
      if (!selection) return null;
      const pool: { id: string }[] = selection.type === "part" ? next.parts : next.links;
      return pool.some((item) => item.id === selection.id) ? selection : null;
    };
    const show = (next: Design) => ({ design: next, sim: syncState(next, get().sim), selection: stillThere(next, get().selection) });
    const fresh = () => ({ metrics: null, steadyMetrics: null, successHistory: [] });

    return {
      design,
      sim: createState(design, traffic),
      ...{ metrics: null, steadyMetrics: null, successHistory: [] },
      selection: null,
      focus: null,
      running,
      speed,
      past: [],
      future: [],

      edit: (change, mergeKey) => {
        const { design: before, past } = get();
        const changed = change(before);
        if (changed === before) return;
        const after = constrain(changed);
        const now = Date.now();
        const merges = mergeKey !== undefined && mergeKey === lastMerge.key && now - lastMerge.at < MERGE_WINDOW_MS;
        lastMerge = { key: mergeKey ?? "", at: now };
        set({ ...show(after), past: merges ? past : [...past, before].slice(-UNDO_LIMIT), future: [] });
      },
      remove: (partId) => get().edit((d) => removeParts(d, new Set([partId]))),
      removeLink: (linkId) => get().edit((d) => ({ ...d, links: d.links.filter((link) => link.id !== linkId) })),
      undo: () => {
        const { past, future, design: now } = get();
        const previous = past.at(-1);
        if (!previous) return;
        lastMerge = { key: "", at: 0 };
        set({ ...show(previous), past: past.slice(0, -1), future: [now, ...future] });
      },
      redo: () => {
        const { past, future, design: now } = get();
        const [next, ...rest] = future;
        if (!next) return;
        lastMerge = { key: "", at: 0 };
        set({ ...show(next), past: [...past, now], future: rest });
      },
      select: (selection) => set({ selection }),
      visit: (partId) => set({ selection: { type: "part", id: partId }, focus: { partId } }),
      send: (event) => set({ sim: applyEvent(get().sim, event, get().design) }),
      setTraffic: (change) => {
        startTraffic = { ...startTraffic, ...change };
        const { sim } = get();
        set({ sim: { ...sim, traffic: { ...sim.traffic, ...change } } });
      },
      setRunning: (next) => set({ running: next }),
      setSpeed: (next) => set({ speed: next }),

      advance: (seconds) => {
        const { design: current, successHistory, steadyMetrics } = get();
        let { sim, metrics } = get();
        const samples: number[] = [];
        for (let t = 0; t < seconds - 1e-9; t += TICK_SECONDS) {
          for (const { at, event } of schedule) if (at >= sim.time && at < sim.time + TICK_SECONDS) sim = applyEvent(sim, event, current);
          const result = step(current, sim, TICK_SECONDS);
          sim = result.state;
          metrics = result.metrics;
          samples.push(metrics.successRate);
        }
        const isStale = !steadyMetrics || !metrics || metrics.time - steadyMetrics.time >= 1;
        set({ sim, metrics, steadyMetrics: isStale ? metrics : steadyMetrics, successHistory: [...successHistory, ...samples].slice(-HISTORY_LENGTH) });
      },
      restart: (nextTraffic = startTraffic) => {
        startTraffic = nextTraffic;
        set({ sim: createState(get().design, startTraffic), ...fresh() });
      },
      load: (nextDesign, nextTraffic, { canUndo = false } = {}) => {
        startTraffic = nextTraffic;
        const { past, design: before } = get();
        set({ design: nextDesign, sim: createState(nextDesign, nextTraffic), ...fresh(), selection: null, past: canUndo ? [...past, before].slice(-UNDO_LIMIT) : [], future: [] });
      },
    };
  });
}
