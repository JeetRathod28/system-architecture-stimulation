"use client";

import Link from "next/link";
import { ServiceLogo } from "@/components/ui/service-logo";
import { LESSONS } from "@/content/lessons";
import { finishedLessons } from "@/lib/preferences";

const LEVELS = ["Basic", "Intermediate", "Advanced"] as const;

export function LessonList() {
  const finished = finishedLessons.use();
  const next = LESSONS.find((lesson) => !finished.includes(lesson.id));
  return (
    <>
      <p className="mt-6 font-semibold">{finished.length} of {LESSONS.length} finished</p>
      <ol className="mt-3 border-t border-rule">
        {LESSONS.map((lesson, i) => {
          const done = finished.includes(lesson.id);
          return (
            <li key={lesson.id} className="border-b border-rule">
              <Link href={`/learn/${lesson.id}`} className={`grid grid-cols-[2.5rem_1fr] items-center gap-x-3 px-2 py-4 hover:bg-marker-soft sm:grid-cols-[2.5rem_1fr_auto] ${lesson === next ? "bg-board" : ""}`}>
                <span aria-hidden className={`grid size-9 place-items-center rounded-full font-bold ${done ? "bg-good text-white" : "bg-ink text-white"}`}>{done ? "✓" : i + 1}</span>
                <span>
                  <span className="block text-lg font-bold leading-snug">{lesson.title}{done && <span className="sr-only"> (finished)</span>}</span>
                  <span className="block text-pencil">{lesson.goal}</span>
                </span>
                <span className="hidden items-center gap-2 sm:flex">
                  <span className="mr-2 text-sm text-pencil">{LEVELS.find((level) => level === lesson.level)}</span>
                  {lesson.services.slice(0, 3).map((id) => <ServiceLogo key={id} service={id} size={30} />)}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </>
  );
}
