"use client";

import Link from "next/link";
import { useState } from "react";
import { ServiceLogo } from "@/components/ui/service-logo";
import { SERVICE_GROUPS } from "@/content/service-types";
import { LEARNABLE } from "@/content/services";
import { skinPreference } from "@/lib/preferences";

export function ServiceIndex() {
  const [search, setSearch] = useState("");
  const skin = skinPreference.use();
  const wanted = search.trim().toLowerCase();
  const matches = LEARNABLE.filter(({ aws, open, lore }) => `${aws.name} ${open.name} ${lore.tagline} ${lore.solves}`.toLowerCase().includes(wanted));
  return (
    <>
      <label className="mt-6 block max-w-md">
        <span className="font-semibold">Search by name or by problem</span>
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Try “password” or “slow”" className="mt-1 w-full rounded-lg px-3 py-2.5 ring-1 ring-inset ring-rule placeholder:text-pencil" />
      </label>
      {matches.length === 0 && <p className="mt-8">Nothing matches “{search}”. Try a shorter word.</p>}
      {SERVICE_GROUPS.map((group) => {
        const members = matches.filter((service) => service.group === group.id);
        if (members.length === 0) return null;
        return (
          <section key={group.id} className="mt-10">
            <h2 className="text-2xl">{group.name}</h2>
            <p className="text-pencil">{group.purpose}</p>
            <ul className="mt-4 grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {members.map((service) => (
                <li key={service.id}>
                  <Link href={`/services/${service.id}`} className="-mx-2 flex items-center gap-3.5 rounded-xl p-2 hover:bg-marker-soft">
                    <ServiceLogo service={service.id} size={52} />
                    <span className="leading-snug"><span className="block font-bold">{service[skin].name}</span>{service.lore.tagline}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
