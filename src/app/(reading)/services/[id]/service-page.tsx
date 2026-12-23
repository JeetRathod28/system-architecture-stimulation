"use client";

import Link from "next/link";
import { ServiceDemo } from "@/components/demos/service-demo";
import { ServiceLogo } from "@/components/ui/service-logo";
import { LESSONS } from "@/content/lessons";
import { getService, LEARNABLE } from "@/content/services";
import { skinPreference } from "@/lib/preferences";

export function ServicePage({ id }: { id: string }) {
  const skin = skinPreference.use();
  const service = getService(id);
  const { lore } = service;
  if (!lore) return null;
  const other = skin === "aws" ? "open" : "aws";
  const lessons = LESSONS.filter((lesson) => lesson.services.includes(id));
  const neighbours = LEARNABLE.filter((item) => item.group === service.group && item.id !== id);

  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        <ServiceLogo service={id} size={128} />
        <div>
          <h1 className="text-4xl">{service[skin].name}</h1>
          <p className="mt-1 text-2xl font-semibold leading-snug">{lore.tagline}</p>
          <p className="mt-3 max-w-[62ch] text-lg leading-relaxed">{lore.solves}</p>
          <p className="mt-3 max-w-[62ch] rounded-lg bg-board px-4 py-3 text-lg leading-snug"><strong>Picture this:</strong> {lore.analogy}</p>
          <p className="mt-3 flex items-center gap-2"><ServiceLogo service={id} skin={other} size={28} /> <span>{other === "open" ? "Outside AWS, a similar job is done by" : "On AWS, the same job is done by"} <strong>{service[other].name}</strong></span></p>
        </div>
      </div>

      <section className="mt-12">
        <h2 className="text-2xl">See the difference</h2>
        <div className="mt-4"><ServiceDemo id={id} name={service[skin].short} /></div>
      </section>

      <div className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
        <section>
          <h2 className="text-2xl">How it works</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-lg leading-relaxed marker:font-bold">{lore.how.map((line) => <li key={line}>{line}</li>)}</ol>
        </section>
        <section>
          <h2 className="text-2xl">The classic mistake</h2>
          <p className="mt-3 text-lg leading-relaxed">{lore.mistake}</p>
        </section>
        <PointList title="Use it when" points={lore.useWhen} mark="✓" tone="text-good" />
        <PointList title="Choose something else when" points={lore.avoidWhen} mark="✕" tone="text-danger" />
      </div>

      <footer className="mt-12 grid gap-10 border-t border-rule pt-8 md:grid-cols-2">
        {lessons.length > 0 && (
          <section>
            <h2 className="text-xl">Use it in a lesson</h2>
            <ul className="mt-2 space-y-1">{lessons.map((lesson) => <li key={lesson.id}><Link className="font-semibold text-marker underline underline-offset-4" href={`/learn/${lesson.id}`}>{lesson.title}</Link></li>)}</ul>
          </section>
        )}
        <section>
          <h2 className="text-xl">Compare with its neighbours</h2>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">{neighbours.map((item) => <li key={item.id}><Link className="flex items-center gap-2 font-semibold hover:underline" href={`/services/${item.id}`}><ServiceLogo service={item.id} size={26} />{item[skin].short}</Link></li>)}</ul>
        </section>
      </footer>
    </main>
  );
}

function PointList({ title, points, mark, tone }: { title: string; points: string[]; mark: string; tone: string }) {
  return (
    <section>
      <h2 className="text-2xl">{title}</h2>
      <ul className="mt-3 space-y-2 text-lg leading-relaxed">{points.map((point) => <li key={point} className="flex gap-3"><span aria-hidden className={`font-bold ${tone}`}>{mark}</span>{point}</li>)}</ul>
    </section>
  );
}
