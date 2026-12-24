import type { Metadata } from "next";
import Link from "next/link";
import { LiveHero } from "./live-hero";
import { buttonClass } from "@/components/ui/button-class";

export const metadata: Metadata = { title: { absolute: "Breakpoint: learn system design by breaking systems" } };

const WAYS = [
  { href: "/learn", title: "Take the lessons", text: "16 steps from one server to a cricket final. Each one breaks, and you repair it." },
  { href: "/sandbox", title: "Build your own", text: "Drag in servers, caches, queues and databases. Raise the traffic until something gives." },
  { href: "/architectures", title: "Open a real shape", text: "Live streaming, video, chat, flash sales, and the styles behind them." },
  { href: "/games", title: "Play a game", text: "Survive a cricket final, solve a breakdown, or beat a cache at its own job." },
  { href: "/services", title: "Know your AWS", text: "What each service solves, shown with and without it." },
];

export default function Home() {
  return (
    <main>
      <section className="mx-auto grid max-w-7xl items-end gap-x-10 gap-y-5 px-5 pb-6 pt-10 lg:grid-cols-[1fr_auto]">
        <div>
          <h1 className="max-w-[18ch] text-5xl leading-[1.02] md:text-6xl">Break it here before it breaks in production</h1>
          <p className="mt-4 max-w-[56ch] text-lg leading-relaxed">This small system is live. Send it more people, or some bots, and see what fails first. Then fix it.</p>
        </div>
        <Link href="/learn/one-server" className={buttonClass("primary", "min-h-12 px-6 text-lg")}>Start lesson 1</Link>
      </section>
      <LiveHero />
      <nav aria-label="Ways to learn" className="mx-auto max-w-7xl px-5 py-12">
        <ul className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-5">
          {WAYS.map((way) => (
            <li key={way.href}>
              <Link href={way.href} className="text-xl font-bold text-marker underline underline-offset-4">{way.title}</Link>
              <p className="mt-1 leading-relaxed">{way.text}</p>
            </li>
          ))}
        </ul>
      </nav>
    </main>
  );
}
