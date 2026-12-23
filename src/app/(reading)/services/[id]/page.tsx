import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ServicePage } from "./service-page";
import { findService, LEARNABLE } from "@/content/services";

export const generateStaticParams = () => LEARNABLE.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: PageProps<"/services/[id]">): Promise<Metadata> {
  const service = findService((await params).id);
  return service?.lore ? { title: service.aws.name, description: service.lore.tagline } : {};
}

export default function Page({ params }: PageProps<"/services/[id]">) {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      {params.then(({ id }) => <ServiceContent id={id} />)}
    </Suspense>
  );
}

function ServiceContent({ id }: { id: string }) {
  if (!findService(id)?.lore) notFound();
  return <ServicePage key={id} id={id} />;
}
