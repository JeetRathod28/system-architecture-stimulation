"use client";

import Image from "next/image";
import { withNames } from "@/content/naming";
import { getService } from "@/content/services";
import { skinPreference } from "@/lib/preferences";
import type { Skin } from "@/content/service-types";

export function useFace(serviceId: string, forced?: Skin) {
  const chosen = skinPreference.use();
  return getService(serviceId)[forced ?? chosen];
}

/** Turns lesson text into words that match the names on the board. */
export function useNames(): (text: string) => string {
  const skin = skinPreference.use();
  return (text) => withNames(text, skin);
}

/** Decorative: the name always appears next to it as text. */
export function ServiceLogo({ service, size = 40, skin }: { service: string; size?: number; skin?: Skin }) {
  const face = useFace(service, skin);
  const isTile = face.icon?.includes("/aws/") || face.icon?.endsWith("users.svg");
  if (!face.icon) {
    const initials = face.name.split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
    return <span aria-hidden style={{ width: size, height: size, fontSize: size * 0.38 }} className="grid shrink-0 place-items-center rounded-md bg-ink font-bold text-white">{initials}</span>;
  }
  return (
    <span aria-hidden style={{ width: size, height: size, padding: isTile ? 0 : size * 0.14 }} className={`block shrink-0 overflow-hidden rounded-md ${isTile ? "" : "bg-paper ring-1 ring-inset ring-rule"}`}>
      <Image src={face.icon} alt="" width={size} height={size} unoptimized loading="eager" draggable={false} className="block size-full max-w-none" />
    </span>
  );
}
