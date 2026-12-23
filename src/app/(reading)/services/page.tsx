import type { Metadata } from "next";
import { ServiceIndex } from "./service-index";

export const metadata: Metadata = { title: "Services" };

export default function ServicesPage() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="text-4xl">What each service is for</h1>
      <p className="mt-3 max-w-[62ch] text-lg leading-relaxed">Learn the job first, then the logo. Switch between AWS and common tools at the top: the job stays the same, only the name changes.</p>
      <ServiceIndex />
    </main>
  );
}
