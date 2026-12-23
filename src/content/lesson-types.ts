import type { Edit } from "@/engine/diagnose";
import type { ScheduledEvent } from "@/store/simulator";
import type { Design, Metrics, PartConfig, PartKind, Traffic } from "@/engine/types";
import { formatCount, formatDuration, formatMoney, formatPercent, formatRate } from "@/lib/format";

export interface Measure {
  read: (metrics: Metrics, design: Design) => number;
  format: (value: number) => string;
}

export const MEASURES = {
  success: { read: (m) => m.successRate, format: formatPercent },
  latency: { read: (m) => m.latency, format: formatDuration },
  cost: { read: (m) => m.hourlyCost, format: (value) => `${formatMoney(value)} per hour` },
  backlog: { read: (m) => m.backlog, format: (value) => `${formatCount(value)} waiting` },
  usersBlocked: { read: (m) => m.users.blocked / Math.max(1, m.users.offered), format: formatPercent },
  databaseWork: { read: (m, d) => handledBy("database", m, d), format: formatRate },
  workerWork: { read: (m, d) => handledBy("worker", m, d), format: formatRate },
} satisfies Record<string, Measure>;

function handledBy(kind: PartKind, metrics: Metrics, design: Design): number {
  return design.parts.reduce((sum, part) => sum + (part.kind === kind ? metrics.parts[part.id].handled : 0), 0);
}

/** Passes when the average over the window [from, to] seconds meets the limit. */
export interface Check {
  label: string;
  measure: keyof typeof MEASURES;
  atLeast?: number;
  atMost?: number;
  from: number;
  to: number;
}

export interface LessonStep {
  title: string;
  /** What to click, in order. */
  todo: string;
  /** What the learner should notice afterwards. */
  notice: string;
  edits: Edit[];
}

export interface Lesson {
  id: string;
  title: string;
  level: "Basic" | "Intermediate" | "Advanced";
  /** What the learner will be able to explain afterwards. */
  goal: string;
  story: string[];
  hint: string;
  services: string[];
  concept?: string;
  design: Design;
  traffic: Traffic;
  schedule: ScheduledEvent[];
  /** What happens during the test, in words. */
  timeline: string;
  duration: number;
  checks: Check[];
  /** Settings the learner cannot change, per kind of part. */
  fixed?: { note: string; settings: Partial<Record<PartKind, Partial<PartConfig>>> };
  /** The part to find on the board before fixing anything. */
  culprit: { part: string; because: string };
  steps: LessonStep[];
  /** The design after every step. */
  solution: Design;
  why: string;
  tradeoff: string;
  recall: { question: string; options: string[]; answer: number; explain: string };
}
