import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArchitectureView } from "./architecture-view";
import { ARCHITECTURES, findArchitecture } from "@/content/architectures";

export const generateStaticParams = () => ARCHITECTURES.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: PageProps<"/architectures/[id]">): Promise<Metadata> {
  const architecture = findArchitecture((await params).id);
  return architecture ? { title: architecture.name, description: architecture.summary } : {};
}

export default function Page({ params }: PageProps<"/architectures/[id]">) {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      {params.then(({ id }) => <ArchitectureContent id={id} />)}
    </Suspense>
  );
}

function ArchitectureContent({ id }: { id: string }) {
  if (!findArchitecture(id)) notFound();
  return <main><ArchitectureView key={id} id={id} /></main>;
}
