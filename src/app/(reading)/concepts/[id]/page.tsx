import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConceptDemo } from "@/components/demos/concept-demos";
import { CONCEPTS, findConcept } from "@/content/concepts";
import { LESSONS } from "@/content/lessons";

export const generateStaticParams = () => CONCEPTS.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: PageProps<"/concepts/[id]">): Promise<Metadata> {
  const concept = findConcept((await params).id);
  return concept ? { title: concept.title, description: concept.question } : {};
}

export default function Page({ params }: PageProps<"/concepts/[id]">) {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      {params.then(({ id }) => <ConceptContent id={id} />)}
    </Suspense>
  );
}

function ConceptContent({ id }: { id: string }) {
  const concept = findConcept(id);
  if (!concept) notFound();
  const lesson = LESSONS.find((item) => item.concept === concept.id);
  return (
    <main className="mx-auto max-w-4xl px-5 py-10">
      <h1 className="text-4xl">{concept.title}</h1>
      <p className="mt-2 text-xl">{concept.question}</p>
      <div className="mt-8"><ConceptDemo id={concept.id} /></div>
      {lesson && <p className="mt-10 border-t border-rule pt-5 text-lg">Use this idea in a lesson: <Link href={`/learn/${lesson.id}`} className="font-semibold text-marker underline underline-offset-4">{lesson.title}</Link></p>}
    </main>
  );
}
