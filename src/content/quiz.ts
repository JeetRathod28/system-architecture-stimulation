import type { Service } from "./service-types";
import { LEARNABLE } from "./services";

export interface Question {
  serviceId: string;
  mode: "logo" | "problem";
  options: string[];
}

const OPTION_COUNT = 4;
const MASTERED_BOX = 3;

/** How well each service is known: 0 is new or missed, 3 is learnt. */
export type Boxes = Record<string, number>;

export function answerBox(boxes: Boxes, serviceId: string, correct: boolean): Boxes {
  const box = boxes[serviceId] ?? 0;
  return { ...boxes, [serviceId]: correct ? Math.min(MASTERED_BOX, box + 1) : 0 };
}

export const learntCount = (boxes: Boxes) => LEARNABLE.filter((service) => boxes[service.id] === MASTERED_BOX).length;

/** Least-known services first. `random` returns 0 to 1, so tests can control it. */
export function nextQuestion(boxes: Boxes, recent: string[], random: () => number): Question {
  const candidates = LEARNABLE.filter((service) => !recent.includes(service.id));
  const lowest = Math.min(...candidates.map((service) => boxes[service.id] ?? 0));
  const pool = candidates.filter((service) => (boxes[service.id] ?? 0) === lowest);
  const target = pool[Math.floor(random() * pool.length)];

  // Neighbours from the same group make better wrong answers than obvious ones.
  const others = shuffle(LEARNABLE.filter((service) => service.id !== target.id), random).sort((a, b) => Number(b.group === target.group) - Number(a.group === target.group));
  const options = shuffle([target, ...others.slice(0, OPTION_COUNT - 1)], random).map((service) => service.id);
  return { serviceId: target.id, mode: random() < 0.5 ? "logo" : "problem", options };
}

/** The problem a service solves, with its own names blanked out so the text does not give the answer away. */
export function problemText({ aws, open, lore }: Service): string {
  const names = [aws, open].flatMap(({ name, short }) => [name, short, ...[name, short].flatMap((text) => text.replace(/^(Amazon|AWS|Apache) /, "").split(/ ?[()]/))]);
  const longestFirst = [...new Set(names)].filter((name) => name.length > 1).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(longestFirst.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "gi");
  return (lore?.solves ?? "").replace(pattern, "_____");
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
