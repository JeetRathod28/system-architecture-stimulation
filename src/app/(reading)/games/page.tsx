import type { Metadata } from "next";
import { GameIndex } from "./game-index";

export const metadata: Metadata = { title: "Games", description: "Four short games that teach system design." };

export default function GamesPage() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-10">
      <h1 className="text-4xl">Learn it by playing</h1>
      <p className="mt-3 max-w-[62ch] text-lg leading-relaxed">Four short games, each training one instinct that good engineers have. Two of them run on the real simulator, so a winning move here is a good design anywhere.</p>
      <GameIndex />
    </main>
  );
}
