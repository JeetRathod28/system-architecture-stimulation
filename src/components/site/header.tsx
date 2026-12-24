"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { Choice } from "@/components/ui/controls";
import { skinPreference } from "@/lib/preferences";

const PAGES = [
  { href: "/learn", label: "Lessons" },
  { href: "/sandbox", label: "Sandbox" },
  { href: "/architectures", label: "Architectures" },
  { href: "/games", label: "Games" },
  { href: "/services", label: "Services" },
  { href: "/quiz", label: "Quiz" },
];

export function Header() {
  return (
    <header className="flex min-h-14 flex-wrap items-center gap-x-6 gap-y-1 border-b border-rule bg-paper px-4 py-1.5">
      <Link href="/" className="text-lg font-extrabold tracking-tight">Breakpoint</Link>
      <nav aria-label="Main" className="order-last w-full overflow-x-auto [scrollbar-width:none] md:order-none md:w-auto">
        <Suspense fallback={<NavLinks path="" />}><CurrentNav /></Suspense>
      </nav>
      <div className="ml-auto"><SkinSwitch /></div>
    </header>
  );
}

function CurrentNav() {
  return <NavLinks path={usePathname()} />;
}

function NavLinks({ path }: { path: string }) {
  return (
    <ul className="flex gap-1">
      {PAGES.map(({ href, label }) => (
        <li key={href}>
          <Link href={href} aria-current={path.startsWith(href) ? "page" : undefined} className="block rounded-lg px-3 py-1.5 text-sm font-semibold hover:bg-marker-soft aria-[current=page]:bg-marker-soft aria-[current=page]:text-marker">{label}</Link>
        </li>
      ))}
    </ul>
  );
}

function SkinSwitch() {
  const skin = skinPreference.use();
  return <Choice hideLabel label="Show names and logos from" value={skin} options={[{ value: "aws", label: "AWS" }, { value: "open", label: "Common tools" }]} onChange={skinPreference.write} />;
}
