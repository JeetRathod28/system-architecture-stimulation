import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LessonPlayerFor } from "./player";
import { findLesson, LESSONS } from "@/content/lessons";

export const generateStaticParams = () => LESSONS.map(({ id }) => ({ lesson: id }));

export async function generateMetadata({ params }: PageProps<"/learn/[lesson]">): Promise<Metadata> {
  const lesson = findLesson((await params).lesson);
  return lesson ? { title: lesson.title, description: lesson.goal } : {};
}

export default function Page({ params }: PageProps<"/learn/[lesson]">) {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      {params.then(({ lesson }) => <LessonContent id={lesson} />)}
    </Suspense>
  );
}

function LessonContent({ id }: { id: string }) {
  if (!findLesson(id)) notFound();
  return <main><LessonPlayerFor key={id} id={id} /></main>;
}
