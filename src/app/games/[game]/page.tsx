import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { findGame, GAMES } from "@/content/games";
import { GameView } from "./game-view";

export const generateStaticParams = () => GAMES.map(({ id }) => ({ game: id }));

export async function generateMetadata({ params }: PageProps<"/games/[game]">): Promise<Metadata> {
  const game = findGame((await params).game);
  return game ? { title: game.title, description: game.rule } : {};
}

export default function Page({ params }: PageProps<"/games/[game]">) {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      {params.then(({ game }) => <GameContent id={game} />)}
    </Suspense>
  );
}

function GameContent({ id }: { id: string }) {
  const game = findGame(id);
  if (!game) notFound();
  return <GameView key={game.id} id={game.id} />;
}
