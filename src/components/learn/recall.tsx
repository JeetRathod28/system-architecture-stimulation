"use client";

import { useState } from "react";

export function Recall({ question, options, answer, explain, onCorrect }: { question: string; options: string[]; answer: number; explain: string; onCorrect?: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const correct = picked === answer;
  return (
    <fieldset>
      <legend className="font-semibold">{question}</legend>
      <div className="mt-3 space-y-2">
        {options.map((option, i) => (
          <button key={option} type="button" disabled={correct} aria-pressed={picked === i} onClick={() => { setPicked(i); if (i === answer) onCorrect?.(); }}
            className={`block w-full rounded-lg border-2 px-3 py-2 text-left ${picked === i ? (correct ? "border-good bg-good-soft" : "border-danger bg-danger-soft") : "border-rule hover:bg-marker-soft"}`}>
            {option}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-3">{picked !== null && (correct ? <><strong>Correct.</strong> {explain}</> : <><strong>Not quite.</strong> Think it through and try another answer.</>)}</p>
    </fieldset>
  );
}
