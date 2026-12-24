"use client";

import type { ComponentType } from "react";
import { BalancerGame } from "@/components/games/balancer-game";
import { CacheGame } from "@/components/games/cache-game";
import { CaseGame } from "@/components/games/case-game";
import { SurvivalGame } from "@/components/games/survival-game";
import type { GameId } from "@/content/games";

const SCREENS: Record<GameId, ComponentType> = {
  "keep-it-alive": SurvivalGame,
  "what-broke": CaseGame,
  "load-balancer": BalancerGame,
  "beat-the-cache": CacheGame,
};

export function GameView({ id }: { id: GameId }) {
  const Screen = SCREENS[id];
  return <Screen />;
}
