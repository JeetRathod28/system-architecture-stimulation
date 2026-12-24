"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Stars } from "@/components/games/game-parts";
import { ServiceLogo } from "@/components/ui/service-logo";
import { GAMES, type GameId } from "@/content/games";
import { bestResults } from "@/lib/preferences";

const PICTURES: Record<GameId, ReactNode> = {
  "keep-it-alive": <WavePicture />,
  "what-broke": <CasePicture />,
  "load-balancer": <LinesPicture />,
  "beat-the-cache": <SlotsPicture />,
};

export function GameIndex() {
  const best = bestResults.use();
  return (
    <ul className="mt-8 grid gap-6 md:grid-cols-3">
      {GAMES.map((game, i) => (
        <li key={game.id} className={i === 0 ? "md:col-span-3" : ""}>
          <Link href={`/games/${game.id}`} className={`group grid h-full overflow-hidden rounded-2xl border-2 border-rule hover:border-marker ${i === 0 ? "md:grid-cols-[1.25fr_1fr]" : "grid-rows-[auto_1fr]"}`}>
            <span aria-hidden className={`grid place-items-center overflow-hidden bg-board ${i === 0 ? "min-h-64" : "h-44"}`}>{PICTURES[game.id]}</span>
            <span className={`flex flex-col p-5 ${i === 0 ? "justify-center md:p-8" : ""}`}>
              <span className={`font-extrabold leading-tight tracking-tight group-hover:text-marker ${i === 0 ? "text-3xl" : "text-xl"}`}>{game.title}</span>
              <span className={`mt-2 leading-relaxed ${i === 0 ? "text-lg" : ""}`}>{game.rule}</span>
              <span className="mt-3 text-sm"><strong>You learn:</strong> {game.learns.charAt(0).toLowerCase() + game.learns.slice(1)}</span>
              <span className="mt-auto flex items-center justify-between gap-3 pt-4 text-sm">{game.minutes}{best[game.id] ? <Stars count={best[game.id].stars} size={22} /> : <span className="text-pencil">Not played yet</span>}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

const WAVE_HEIGHTS = [10, 18, 26, 34, 48, 56, 70, 100];

/** Eight waves, each taller, with the small system they are heading for. */
function WavePicture() {
  return (
    <span className="flex w-full items-end gap-5 px-8 pb-8 pt-10">
      <span className="flex h-40 flex-1 items-end gap-2">
        {WAVE_HEIGHTS.map((height, i) => <span key={height} className={`flex-1 rounded-t-md ${i < 3 ? "bg-good" : i === 3 ? "bg-warn-fill" : "bg-ink"}`} style={{ height: `${height}%` }} />)}
      </span>
      <span className="flex flex-col gap-2"><ServiceLogo service="ec2" size={52} /><ServiceLogo service="rds" size={52} /></span>
    </span>
  );
}

function CasePicture() {
  return (
    <span className="flex items-center gap-3">
      {["elb", "ec2", "rds"].map((service, i) => (
        <span key={service} className={`relative rounded-xl border-2 bg-paper p-3 ${i === 1 ? "border-danger" : "border-dashed border-pencil"}`}>
          <ServiceLogo service={service} size={40} />
          {i === 1 && <svg viewBox="0 0 40 40" width={64} height={64} className="absolute -bottom-7 -right-8"><circle cx={16} cy={16} r={11} strokeWidth={4} className="fill-marker/15 stroke-ink" /><path d="M24.5 24.5 L36 36" strokeWidth={6} strokeLinecap="round" className="stroke-ink" /></svg>}
        </span>
      ))}
    </span>
  );
}

function LinesPicture() {
  return (
    <span className="flex h-32 items-end gap-4">
      {[2, 5, 3].map((blocks, i) => (
        <span key={i} className="flex h-full w-12 flex-col-reverse gap-1 rounded-lg bg-paper p-1.5">
          {Array.from({ length: 6 }, (_, slot) => <span key={slot} className={`flex-1 rounded-sm ${slot < blocks ? (blocks > 4 ? "bg-danger" : "bg-ink") : "bg-board"}`} />)}
        </span>
      ))}
    </span>
  );
}

function SlotsPicture() {
  return <span className="grid grid-cols-4 gap-2 text-3xl">{["🏏", "📰", "🎸", "🐈"].map((picture, i) => <span key={picture} className={`grid size-14 place-items-center rounded-xl bg-paper ${i === 1 ? "translate-y-5 rotate-12 ring-2 ring-danger" : ""}`}>{picture}</span>)}</span>;
}
