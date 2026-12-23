import type { Metadata } from "next";
import { Sandbox } from "./sandbox";

export const metadata: Metadata = { title: "Sandbox" };

export default function SandboxPage() {
  return (
    <main>
      <h1 className="sr-only">Sandbox</h1>
      <Sandbox />
    </main>
  );
}
