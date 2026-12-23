"use client";

import { LessonPlayer } from "@/components/learn/lesson-player";
import { findLesson } from "@/content/lessons";

/** Looks the lesson up in the browser, so its design is not sent twice. */
export function LessonPlayerFor({ id }: { id: string }) {
  const lesson = findLesson(id);
  return lesson ? <LessonPlayer lesson={lesson} /> : null;
}
