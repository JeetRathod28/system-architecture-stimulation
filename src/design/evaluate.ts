import { MEASURES, type Check, type Lesson } from "@/content/lesson-types";
import { applyEvent, createState, step } from "@/engine/simulate";
import type { Design, Metrics, Part, PartConfig } from "@/engine/types";
import { patchPart } from "./edits";

const STEP_SECONDS = 0.5;

export interface CheckResult {
  check: Check;
  value: number;
  passed: boolean;
}

/** Keeps the user mix and any fixed settings as the lesson defines them. */
export function applyLessonRules(lesson: Lesson, design: Design): Design {
  const crowds = lesson.design.parts.filter((part) => part.kind === "client");
  const isOriginal = (part: Part) => crowds.some((crowd) => crowd.id === part.id);
  // Extra users would draw visitors away from the system being tested. Only one part may stand in for deleted users.
  const standIn = design.parts.some(isOriginal) ? undefined : design.parts.find((part) => part.kind === "client");
  const crowdFor = (part: Part): Partial<PartConfig> => crowds.find((crowd) => crowd.id === part.id)?.config ?? (part === standIn ? crowds[0].config : { trafficShare: 0 });
  let result = design;
  for (const part of design.parts) {
    const rules = part.kind === "client" ? crowdFor(part) : lesson.fixed?.settings[part.kind];
    if (rules) result = patchPart(result, part.id, rules);
  }
  return result;
}

/** Runs the lesson's whole scenario at once. The same code judges learners and tests the lessons. */
export function evaluateLesson(lesson: Lesson, candidate: Design): { passed: boolean; results: CheckResult[] } {
  const design = applyLessonRules(lesson, candidate);
  let state = createState(design, lesson.traffic);
  const history: Metrics[] = [];
  for (let time = 0; time < lesson.duration; time += STEP_SECONDS) {
    for (const { at, event } of lesson.schedule) if (at >= time && at < time + STEP_SECONDS) state = applyEvent(state, event, design);
    const next = step(design, state, STEP_SECONDS);
    state = next.state;
    history.push(next.metrics);
  }
  const results = lesson.checks.map((check) => judge(check, history, design));
  return { passed: results.every((result) => result.passed), results };
}

function judge(check: Check, history: Metrics[], design: Design): CheckResult {
  const values = history.filter((m) => m.time > check.from && m.time <= check.to).map((m) => MEASURES[check.measure].read(m, design));
  const value = values.reduce((sum, item) => sum + item, 0) / values.length;
  const passed = value >= (check.atLeast ?? -Infinity) && value <= (check.atMost ?? Infinity);
  return { check, value, passed };
}
