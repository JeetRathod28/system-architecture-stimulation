"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, type ReactNode } from "react";
import { buttonClass } from "@/components/ui/button-class";
import { Button } from "@/components/ui/controls";
import { findGame, type GameId } from "@/content/games";
import { bestResults } from "@/lib/preferences";

const MOST_STARS = 3;
/** Shorter than a decision, longer than the second half of a double click. */
const DOUBLE_CLICK_MS = 250;

/** Takes the focus when it appears, so keyboard and screen reader users land on what is new. */
export function FocusHeading({ level: Heading = "h1", keepScroll, className = "", children }: { level?: "h1" | "h2"; keepScroll?: boolean; className?: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: keepScroll }), [keepScroll]);
  return <Heading ref={heading} tabIndex={-1} className={`outline-none ${className}`}>{children}</Heading>;
}

/** Tells whether a turn has been on screen long enough for a click to be meant for it. */
export function useTurnGuard(turn: number): () => boolean {
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [turn]);
  return useCallback(() => performance.now() - shownAt.current >= DOUBLE_CLICK_MS, []);
}

export function Stars({ count, size = 28, animate }: { count: number; size?: number; animate?: boolean }) {
  return (
    <span role="img" aria-label={`${count} of ${MOST_STARS} stars`} className="inline-flex gap-1">
      {Array.from({ length: MOST_STARS }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" width={size} height={size} aria-hidden style={animate && i < count ? { animation: `game-pop 420ms ${200 + i * 220}ms both` } : undefined}>
          <path d="M12 2.5 L15 9 L22 9.8 L16.8 14.6 L18.3 21.5 L12 18 L5.7 21.5 L7.2 14.6 L2 9.8 L9 9 Z" strokeWidth={1.6} strokeLinejoin="round" className={i < count ? "fill-warn-fill stroke-warn" : "fill-none stroke-pencil"} />
        </svg>
      ))}
    </span>
  );
}

/** First screen of every game: one sentence, how to play, and a button. */
export function Intro({ id, children, onStart }: { id: GameId; children: ReactNode; onStart: () => void }) {
  const game = findGame(id)!;
  const best = bestResults.use()[id];
  return (
    <main className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-3xl px-5 py-10">
      <Link href="/games" className="font-semibold text-marker underline underline-offset-4">All games</Link>
      <h1 className="mt-4 text-5xl leading-[1.05]">{game.title}</h1>
      <p className="mt-4 text-xl leading-relaxed">{game.rule}</p>
      <div className="mt-6 rounded-xl bg-board p-5 text-lg leading-relaxed">{children}</div>
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button tone="primary" className="min-h-12 px-8 text-lg" onClick={onStart}>Play</Button>
        <span>About {game.minutes}</span>
        {best && <span className="flex items-center gap-2">Your best <Stars count={best.stars} size={22} /></span>}
      </div>
    </main>
  );
}

/** Last screen of every game: the result first, then why, then what to do next. */
export function Result({ title, stars, children, links, onAgain }: { title: string; stars: number; children: ReactNode; links: { href: string; label: string }[]; onAgain: () => void }) {
  return (
    <main className="mx-auto min-h-[calc(100dvh-3.5rem)] max-w-3xl px-5 py-10">
      <Stars count={stars} size={56} animate />
      <FocusHeading className="mt-3 text-4xl">{title}</FocusHeading>
      <div className="mt-5 space-y-5 text-lg leading-relaxed">{children}</div>
      <div className="mt-8 flex flex-wrap gap-3">
        <Button tone="primary" className="min-h-11 px-5 text-base" onClick={onAgain}>Play again</Button>
        {links.map(({ href, label }) => <Link key={href} href={href} className={buttonClass("plain", "min-h-11 px-5 text-base")}>{label}</Link>)}
        <Link href="/games" className={buttonClass("plain", "min-h-11 px-5 text-base")}>All games</Link>
      </div>
    </main>
  );
}

/** Compares the player with the automatic methods. */
export function ScoreBars({ rows, most }: { rows: { label: string; value: number; you?: boolean }[]; most: number }) {
  return (
    <ul className="space-y-2.5">
      {rows.map(({ label, value, you }) => (
        <li key={label} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-3 text-base sm:grid-cols-[13rem_1fr_2.5rem]">
          <span className={you ? "font-bold" : ""}>{label}</span>
          <span aria-hidden className="h-5 overflow-hidden rounded bg-board"><span className={`block h-full rounded ${you ? "bg-marker" : "bg-pencil"}`} style={{ width: `${(value / most) * 100}%` }} /></span>
          <span className="text-right font-bold tabular-nums">{value}</span>
        </li>
      ))}
    </ul>
  );
}
