import type { Metadata } from "next";
import { Quiz } from "./quiz";

export const metadata: Metadata = { title: "Quiz" };

export default function QuizPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10">
      <h1 className="text-4xl">Do you remember them?</h1>
      <p className="mt-3 text-lg leading-relaxed">Services you miss come back sooner. Answer one correctly three times and it counts as learnt.</p>
      <Quiz />
    </main>
  );
}
