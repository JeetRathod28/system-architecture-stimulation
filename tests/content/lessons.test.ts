import { describe, expect, it } from "vitest";
import { LESSONS } from "@/content/lessons";
import { MEASURES } from "@/content/lesson-types";
import { findService } from "@/content/services";
import { applyEdits, editsAreDone } from "@/design/edits";
import { evaluateLesson } from "@/design/evaluate";

const report = ({ results }: ReturnType<typeof evaluateLesson>) =>
  results.map(({ check, value, passed }) => `${passed ? "ok  " : "FAIL"} ${check.label}: ${MEASURES[check.measure].format(value)}`).join("\n");

describe.each(LESSONS)("lesson: $id", (lesson) => {
  it("starts broken", () => {
    expect(evaluateLesson(lesson, lesson.design).passed).toBe(false);
  });
  it("is passed by its solution", () => {
    const outcome = evaluateLesson(lesson, lesson.solution);
    expect(outcome.passed, report(outcome)).toBe(true);
  });
  it("has steps that can be followed one by one", () => {
    expect(lesson.design.parts.map((part) => part.id)).toContain(lesson.culprit.part);
    let design = lesson.design;
    for (const step of lesson.steps) {
      expect(editsAreDone(design, step.edits), `${step.title} is not done yet`).toBe(false);
      design = applyEdits(design, step.edits);
      expect(editsAreDone(design, step.edits), `${step.title} is done`).toBe(true);
    }
  });
  it("cannot be passed by deleting the system", () => {
    const users = lesson.design.parts.filter((part) => part.kind === "client");
    expect(evaluateLesson(lesson, { parts: users, links: [] }).passed).toBe(false);
  });
  it("refers to real services and a valid answer", () => {
    for (const id of lesson.services) expect(findService(id)?.lore, id).toBeTruthy();
    expect(lesson.recall.options[lesson.recall.answer]).toBeDefined();
    for (const check of lesson.checks) expect(check.to).toBeLessThanOrEqual(lesson.duration);
  });
});

it("has 16 lessons with unique ids", () => {
  expect(new Set(LESSONS.map((lesson) => lesson.id)).size).toBe(16);
});
