import type { Metadata } from "next";
import { ArchitectureIndex } from "./architecture-index";

export const metadata: Metadata = { title: "Architectures" };

export default function ArchitecturesPage() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="text-4xl">Open a complete system</h1>
      <p className="mt-3 max-w-[62ch] text-lg leading-relaxed">Walk through it part by part, then try to break it. The products are teaching designs inspired by well-known services, not their real internals, and all traffic numbers are examples.</p>
      <ArchitectureIndex />
    </main>
  );
}
