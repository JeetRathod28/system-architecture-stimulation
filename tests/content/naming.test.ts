import { describe, expect, it } from "vitest";
import { ARCHITECTURES } from "@/content/architectures";
import { LESSONS } from "@/content/lessons";
import { withNames } from "@/content/naming";
import { SERVICES } from "@/content/services";

const lessonTexts = LESSONS.map((lesson) => ({
  id: lesson.id,
  texts: [...lesson.story, lesson.hint, lesson.timeline, lesson.why, lesson.tradeoff, lesson.goal, lesson.title, lesson.fixed?.note ?? "", lesson.culprit.because, ...lesson.steps.flatMap((step) => [step.title, step.todo, step.notice])],
}));
const tourTexts = ARCHITECTURES.map((item) => ({
  id: item.id,
  texts: [item.summary, item.goodFor, item.painful, ...item.tour.flatMap((stop) => [stop.title, stop.text]), ...item.experiments.flatMap((experiment) => [experiment.label, experiment.watch])],
}));

// Names that are also ordinary words, or the same on both sides, cannot mislead anyone.
const awsOnly = SERVICES.filter((service) => service.aws.short !== service.open.short && !["workers", "auto-scaling"].includes(service.id));

describe("names follow the chosen set", () => {
  it.each([...lessonTexts, ...tourTexts])("$id never shows an AWS name to someone using common tools", ({ texts }) => {
    for (const text of texts) {
      const shown = withNames(text, "open");
      expect(shown).not.toMatch(/[{}]|\bAWS\b/);
      for (const { aws } of awsOnly) expect(new RegExp(`(^|\\W)${aws.short.replace(/[()]/g, "\\$&")}(\\W|$)`).test(shown), `"${aws.short}" in: ${shown}`).toBe(false);
      expect(withNames(text, "aws")).not.toMatch(/[{}]/);
    }
  });
  it("fills in the name shown on the board", () => {
    expect(withNames("Click {ec2}, then {elasticache}.", "open")).toBe("Click Linux server, then Redis.");
    expect(withNames("Click {ec2}, then {elasticache}.", "aws")).toBe("Click EC2, then ElastiCache.");
  });
});
