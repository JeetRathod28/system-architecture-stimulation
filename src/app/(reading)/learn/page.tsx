import type { Metadata } from "next";
import Link from "next/link";
import { LessonList } from "./lesson-list";
import { CONCEPTS } from "@/content/concepts";

export const metadata: Metadata = { title: "Lessons" };

export default function LearnPage() {
  return (
    <main className="mx-auto max-w-5xl px-5 py-10">
      <h1 className="text-4xl">From one server to a cricket final</h1>
      <p className="mt-3 max-w-[60ch] text-lg leading-relaxed">Each lesson gives you a system that is about to break. You watch it fail, find the weak part, repair it step by step, and learn why the repair works. Take them in order: each one uses what came before.</p>
      <LessonList />
      <h2 className="mt-14 text-2xl">Ideas worth playing with</h2>
      <p className="mt-2 max-w-[60ch]">Small experiments for things that are hard to picture.</p>
      <ul className="mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2">
        {CONCEPTS.map((concept) => (
          <li key={concept.id}>
            <Link href={`/concepts/${concept.id}`} className="text-lg font-bold text-marker underline underline-offset-4">{concept.title}</Link>
            <p className="mt-0.5">{concept.question}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
