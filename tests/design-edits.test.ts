import { describe, expect, it } from "vitest";
import { ARCHITECTURES } from "@/content/architectures";
import { LESSONS } from "@/content/lessons";
import { LEARNABLE } from "@/content/services";
import { problemText } from "@/content/quiz";
import { build } from "@/design/build";
import { copiesOf, MAX_TILES } from "@/design/card";
import { addPart, applyEdits, connect, editsAreDone } from "@/design/edits";
import type { Edit } from "@/engine/diagnose";
import { last, run } from "./engine/helpers";

const start = build({ users: "users", app: "ec2" }, "users > app");
const guard: Edit[] = [{ type: "insertAfter", partId: "users", service: "waf" }];
const services = (design: typeof start) => design.parts.map((part) => part.service).sort();

describe("ticking lesson steps", () => {
  const loose = addPart(start, "waf", 0, 300).design;
  const bypassed = connect(connect(loose, "users", "waf-1"), "waf-1", "app");

  it("waits until a new part is connected", () => {
    expect(editsAreDone(loose, guard)).toBe(false);
  });
  it("waits until the old way around the new part is removed", () => {
    expect(editsAreDone(bypassed, guard)).toBe(false);
    const finished = { ...bypassed, links: bypassed.links.filter((link) => link.source !== "users" || link.target !== "app") };
    expect(editsAreDone(finished, guard)).toBe(true);
  });
  it("waits for the settings the step asks for", () => {
    const strict: Edit[] = [{ type: "insertAfter", partId: "users", service: "waf", patch: { strictness: 0.7 } }];
    expect(editsAreDone(applyEdits(start, guard), strict)).toBe(false);
  });
  it.each([["a loose part", loose], ["a part that can be bypassed", bypassed]])("'Do it for me' finishes from %s without adding another", (_name, design) => {
    const after = applyEdits(design, guard);
    expect(services(after)).toEqual(["ec2", "users", "waf"]);
    expect(after.links.map((link) => `${link.source}>${link.target}`).sort()).toEqual(["users>waf-1", "waf-1>app"]);
    expect(editsAreDone(after, guard)).toBe(true);
  });
  it.each(LESSONS)("$id: every step can be finished after its parts were only dropped on the board", (lesson) => {
    let design = lesson.design;
    for (const step of lesson.steps) {
      const dropped = step.edits.reduce((d, edit) => ("service" in edit && !edit.service.startsWith("#") ? addPart(d, edit.service, 0, 900).design : d), design);
      if (dropped !== design) expect(editsAreDone(dropped, step.edits), step.title).toBe(false);
      const finished = applyEdits(dropped, step.edits);
      expect(editsAreDone(finished, step.edits), step.title).toBe(true);
      expect(finished.parts).toHaveLength(applyEdits(design, step.edits).parts.length);
      design = finished;
    }
    for (const step of lesson.steps) expect(editsAreDone(design, step.edits), `${step.title} stays done`).toBe(true);
  });
});

describe("parts that were connected the wrong way round", () => {
  it.each(LESSONS)("$id: 'Do it for me' still finishes every step", (lesson) => {
    let design = lesson.design;
    for (const step of lesson.steps) {
      const wanted = step.edits.flatMap((edit) => ("service" in edit && !edit.service.startsWith("#") ? [edit.service] : []));
      for (const service of wanted) {
        for (const from of design.parts) {
          // Clicking a part in the list while another is selected draws a line from the selected one.
          const added = addPart(design, service, 0, 900);
          const stray = connect(added.design, from.id, added.id);
          expect(editsAreDone(applyEdits(stray, step.edits), step.edits), `${step.title}, drawn from ${from.id}`).toBe(true);
        }
      }
      design = applyEdits(design, step.edits);
    }
  });
});

describe("drawing copies", () => {
  it("draws every server a lesson asks for up to 32, one by one", () => {
    expect(MAX_TILES).toBeGreaterThanOrEqual(32);
  });
  it("draws the replicas of every shard", () => {
    const db = build({ db: ["rds", { shards: 3, replicas: 2 }] }, "").parts[0];
    expect(copiesOf(db)).toBe(9);
  });
});

describe("architecture experiments", () => {
  const live = ARCHITECTURES.find((item) => item.id === "live-streaming")!;
  it("every experiment does something", () => {
    for (const { experiments } of ARCHITECTURES) for (const { label, events } of experiments) expect(events.length, label).toBeGreaterThan(0);
  });
  it("tapping home at the end of a match hurts the servers, not the front door", () => {
    const { events } = live.experiments.find((item) => item.label.startsWith("Match ends"))!;
    const { parts } = last(run(live.design, live.traffic, 20, events.map((event) => ({ at: 2, event }))));
    expect(parts.api.load).toBeGreaterThan(1);
    expect(parts.users.load).toBeLessThan(1);
  });
  it("the last over is survived", () => {
    const { events } = live.experiments.find((item) => item.label.startsWith("The last over"))!;
    expect(last(run(live.design, live.traffic, 20, events.map((event) => ({ at: 2, event })))).successRate).toBeGreaterThan(0.99);
  });
});

it.each(LEARNABLE)("the quiz does not give away $id", (service) => {
  const text = problemText(service).toLowerCase();
  for (const name of [service.aws.name, service.open.name, service.aws.short, service.open.short]) expect(text).not.toContain(name.toLowerCase());
  if (service.id === "msk") expect(text).not.toContain("kafka");
});
