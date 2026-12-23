"use client";

import Link from "next/link";
import { ServiceLogo } from "@/components/ui/service-logo";
import { ARCHITECTURES } from "@/content/architectures";
import { formatRate } from "@/lib/format";

const GROUPS = [
  { id: "Styles", title: "Styles", text: "General ways to arrange a system." },
  { id: "Products", title: "Products", text: "What those styles look like when a real problem shapes them." },
] as const;

export function ArchitectureIndex() {
  return GROUPS.map((group) => (
    <section key={group.id} className="mt-10">
      <h2 className="text-2xl">{group.title}</h2>
      <p className="text-pencil">{group.text}</p>
      <ul className="mt-3 border-t border-rule">
        {ARCHITECTURES.filter((item) => item.group === group.id).map((item) => {
          const services = [...new Set(item.design.parts.map((part) => part.service))].filter((id) => id !== "users");
          return (
            <li key={item.id} className="border-b border-rule">
              <Link href={`/architectures/${item.id}`} className="grid items-center gap-x-8 gap-y-3 px-2 py-5 hover:bg-marker-soft md:grid-cols-[1fr_auto]">
                <span>
                  <span className="block text-xl font-bold">{item.name}</span>
                  <span className="block text-lg">{item.summary}</span>
                  <span className="block text-sm text-pencil">Starts at {formatRate(item.traffic.usersRps)} requests</span>
                </span>
                <span className="flex max-w-80 flex-wrap gap-1.5 md:justify-end">{services.map((id) => <ServiceLogo key={id} service={id} size={34} />)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}
