"use client";

import { useState } from "react";
import { DRAG_TYPE } from "@/components/canvas/board";
import { useSimulator, useSimulatorStore } from "@/components/simulator-context";
import { ServiceLogo } from "@/components/ui/service-logo";
import { SERVICE_GROUPS } from "@/content/service-types";
import { PLACEABLE } from "@/content/services";
import { COLUMN } from "@/design/build";
import { addPart, connect } from "@/design/edits";
import { MAX_PARTS } from "@/engine/defaults";
import { skinPreference } from "@/lib/preferences";

export function Palette() {
  const [search, setSearch] = useState("");
  const skin = skinPreference.use();
  const store = useSimulatorStore();
  const isFull = useSimulator((state) => state.design.parts.length >= MAX_PARTS);
  const wanted = search.trim().toLowerCase();
  const matches = PLACEABLE.filter((service) => [service.aws.name, service.aws.short, service.open.name, service.lore?.tagline ?? "", service.kind].some((text) => text.toLowerCase().includes(wanted)));

  function add(serviceId: string) {
    const { design, selection, edit, select } = store.getState();
    const anchor = selection?.type === "part" ? design.parts.find((part) => part.id === selection.id) : undefined;
    const rightmost = Math.max(0, ...design.parts.map((part) => part.x));
    const added = addPart(design, serviceId, anchor ? anchor.x + COLUMN : rightmost + COLUMN, anchor?.y ?? 0);
    // Clicking while a part is selected means "add this after it".
    edit(() => (anchor ? connect(added.design, anchor.id, added.id) : added.design));
    select({ type: "part", id: added.id });
  }

  return (
    <div className="p-3">
      <label className="block">
        <span className="sr-only">Search parts</span>
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search parts" className="w-full rounded-lg px-3 py-2 text-sm ring-1 ring-inset ring-rule placeholder:text-pencil" />
      </label>
      <p className="mt-2 text-xs leading-snug text-pencil">{isFull ? `This board is full (${MAX_PARTS} parts). Remove one to add another.` : "Drag a part onto the board, or click to add it after the selected part."}</p>
      {matches.length === 0 && <p className="mt-6 text-sm">No part matches “{search}”. Try “cache” or “queue”.</p>}
      {SERVICE_GROUPS.map((group) => {
        const members = matches.filter((service) => service.group === group.id);
        if (members.length === 0) return null;
        return (
          <section key={group.id} className="mt-4">
            <h3 className="text-sm">{group.name}</h3>
            <ul className="mt-1">
              {members.map((service) => (
                <li key={service.id}>
                  <button
                    type="button" draggable={!isFull} disabled={isFull} title={service.lore?.tagline}
                    onDragStart={(event) => { event.dataTransfer.setData(DRAG_TYPE, service.id); event.dataTransfer.effectAllowed = "copy"; }}
                    onClick={() => add(service.id)}
                    className="flex w-full cursor-grab items-center gap-2.5 rounded-lg p-1.5 text-left text-sm font-semibold hover:bg-marker-soft active:cursor-grabbing"
                  >
                    <ServiceLogo service={service.id} size={30} />
                    <span className="leading-tight">{service[skin].short}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
