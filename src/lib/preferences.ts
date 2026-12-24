"use client";

import { useSyncExternalStore } from "react";
import type { Skin } from "@/content/service-types";

/** A small value kept in the browser and shared by every component that uses it. */
export function createPreference<T>(key: string, fallback: T, isValid: (value: unknown) => value is T) {
  const listeners = new Set<() => void>();
  let cached: { raw: string | null; value: T } | null = null;

  function read(): T {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      // Storage can be blocked by privacy settings. The value then lasts until the page closes.
      return cached?.value ?? fallback;
    }
    if (cached && cached.raw === raw) return cached.value;
    let value = fallback;
    try {
      const parsed: unknown = raw === null ? fallback : JSON.parse(raw);
      if (isValid(parsed)) value = parsed;
    } catch {
      value = fallback;
    }
    cached = { raw, value };
    return value;
  }

  function write(value: T) {
    const raw = JSON.stringify(value);
    cached = { raw, value };
    try {
      window.localStorage.setItem(key, raw);
    } catch {
      // See above: still works for this visit.
    }
    listeners.forEach((notify) => notify());
  }

  function subscribe(notify: () => void) {
    listeners.add(notify);
    window.addEventListener("storage", notify);
    return () => {
      listeners.delete(notify);
      window.removeEventListener("storage", notify);
    };
  }

  const use = () => useSyncExternalStore(subscribe, read, () => fallback);
  return { use, read, write };
}

const isBoolean = (value: unknown): value is boolean => typeof value === "boolean";
const isSkin = (value: unknown): value is Skin => value === "aws" || value === "open";
const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

export const skinPreference = createPreference<Skin>("sds:skin", "aws", isSkin);
export const hintsPreference = createPreference<boolean>("sds:hints", true, isBoolean);
export interface BestResult {
  stars: number;
  score: number;
}
const isBestResults = (value: unknown): value is Record<string, BestResult> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
  && Object.values(value).every((item) => typeof item === "object" && item !== null && [0, 1, 2, 3].includes(item.stars) && Number.isFinite(item.score) && item.score >= 0);
export const bestResults = createPreference<Record<string, BestResult>>("sds:games", {}, isBestResults);

/** Keeps the better of the old and the new result. */
export function recordResult(gameId: string, result: BestResult): void {
  const all = bestResults.read();
  const best = Object.hasOwn(all, gameId) ? all[gameId] : undefined;
  if (best && (best.stars > result.stars || (best.stars === result.stars && best.score >= result.score))) return;
  bestResults.write({ ...all, [gameId]: result });
}

export const finishedLessons = createPreference<string[]>("sds:finished", [], isStringList);

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const useReducedMotion = () => useMediaQuery("(prefers-reduced-motion: reduce)");
