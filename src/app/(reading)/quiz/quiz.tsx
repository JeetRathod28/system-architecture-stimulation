"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/controls";
import { ServiceLogo } from "@/components/ui/service-logo";
import { answerBox, learntCount, nextQuestion, problemText, type Boxes, type Question } from "@/content/quiz";
import { getService, LEARNABLE } from "@/content/services";
import { createPreference, skinPreference } from "@/lib/preferences";

const REMEMBER_RECENT = 5;
const isBoxes = (value: unknown): value is Boxes => typeof value === "object" && value !== null && !Array.isArray(value) && Object.values(value).every((box) => typeof box === "number");
const boxesPreference = createPreference<Boxes>("sds:quiz", {}, isBoxes);

export function Quiz() {
  const boxes = boxesPreference.use();
  const skin = skinPreference.use();
  const [question, setQuestion] = useState<Question | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    // Chosen after the page loads, because it depends on chance and on what this browser remembers.
    const timer = setTimeout(() => setQuestion((current) => current ?? nextQuestion(boxesPreference.read(), [], Math.random)), 0);
    return () => clearTimeout(timer);
  }, []);

  if (!question) return <div className="h-96" />;
  const service = getService(question.serviceId);
  const lore = service.lore!;
  const correct = picked === question.serviceId;

  function pick(id: string) {
    setPicked(id);
    boxesPreference.write(answerBox(boxes, question!.serviceId, id === question!.serviceId));
  }
  function next() {
    const seen = [...recent, question!.serviceId].slice(-REMEMBER_RECENT);
    setRecent(seen);
    setPicked(null);
    setQuestion(nextQuestion(boxesPreference.read(), seen, Math.random));
  }

  return (
    <>
      <div className="mt-6">
        <div className="h-2 overflow-hidden rounded-full bg-board"><div className="h-full rounded-full bg-good" style={{ width: `${(learntCount(boxes) / LEARNABLE.length) * 100}%` }} /></div>
        <p className="mt-1 text-sm">{learntCount(boxes)} of {LEARNABLE.length} learnt</p>
      </div>
      <fieldset className="mt-8">
        <legend className="text-xl font-bold leading-snug">
          {question.mode === "logo" ? "What does this service do?" : problemText(service)}
        </legend>
        {question.mode === "logo" && <div className="mt-4 flex items-center gap-4"><ServiceLogo service={service.id} size={96} /><span className="text-xl font-bold">{service[skin].name}</span></div>}
        {question.mode === "problem" && <p className="mt-1">Which service is this?</p>}
        <div className="mt-5 space-y-2.5">
          {question.options.map((id) => {
            const option = getService(id);
            const state = picked === null ? "border-rule hover:bg-marker-soft" : id === question.serviceId ? "border-good bg-good-soft" : id === picked ? "border-danger bg-danger-soft" : "border-rule opacity-60";
            return (
              <button key={id} type="button" disabled={picked !== null} onClick={() => pick(id)} className={`flex min-h-14 w-full items-center gap-3 rounded-xl border-2 px-4 py-2.5 text-left text-lg leading-snug ${state}`}>
                {question.mode === "problem" ? <><ServiceLogo service={id} size={36} />{option[skin].name}</> : option.lore!.tagline}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div aria-live="polite" className="mt-5 min-h-32">
        {picked && (
          <>
            <p className="text-lg"><strong>{correct ? "Correct." : `It is ${service[skin].name}.`}</strong> {lore.analogy}</p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Button tone="primary" autoFocus onClick={next}>Next question</Button>
              <Link href={`/services/${service.id}`} className="font-semibold text-marker underline underline-offset-4">Read about {service[skin].short}</Link>
            </div>
          </>
        )}
      </div>
    </>
  );
}
