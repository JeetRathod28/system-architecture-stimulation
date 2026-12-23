import { defaultConfig } from "@/engine/defaults";
import { applyEvent, createState, step } from "@/engine/simulate";
import type { Design, LinkCarries, Metrics, PartConfig, PartKind, SimEvent, Traffic } from "@/engine/types";

type Spec = Record<string, [PartKind, Partial<PartConfig>?]>;

/** design({ a: ["client"], b: ["service"] }, "a>b", "a>c:write") */
export function design(spec: Spec, ...links: string[]): Design {
  return {
    parts: Object.entries(spec).map(([id, [kind, config]]) => ({
      id, kind, service: kind, x: 0, y: 0, config: { ...defaultConfig(kind), ...config },
    })),
    links: links.map((link) => {
      const [path, carries = "all"] = link.split(":");
      const [source, target] = path.split(">");
      return { id: path, source, target, weight: 1, carries: carries as LinkCarries };
    }),
  };
}

export function run(
  target: Design,
  traffic: Partial<Traffic>,
  seconds: number,
  events: { at: number; event: SimEvent }[] = [],
): Metrics[] {
  let state = createState(target, { usersRps: 0, botRps: 0, ...traffic });
  const history: Metrics[] = [];
  const dt = 0.5;
  for (let t = 0; t < seconds; t += dt) {
    for (const { at, event } of events) if (at >= t && at < t + dt) state = applyEvent(state, event, target);
    const result = step(target, state, dt);
    state = result.state;
    history.push(result.metrics);
  }
  return history;
}

export const last = (history: Metrics[]) => history[history.length - 1];
