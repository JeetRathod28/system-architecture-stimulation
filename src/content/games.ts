export const GAMES = [
  { id: "keep-it-alive", title: "Keep It Alive", minutes: "5 minutes", rule: "Traffic comes in waves. Earn coins by serving visitors, and buy the right part before the next wave.", learns: "Which part fixes which problem" },
  { id: "what-broke", title: "What Broke?", minutes: "4 minutes", rule: "A system is failing. Look inside as few parts as you can, name the culprit, then pick the cure.", learns: "Finding the real bottleneck" },
  { id: "load-balancer", title: "You Are the Load Balancer", minutes: "1 minute", rule: "Send each request to a server that has room. A request that does not fit is lost.", learns: "Why balancing methods differ" },
  { id: "beat-the-cache", title: "Beat the Cache", minutes: "2 minutes", rule: "Your cache holds four videos. When a new one is asked for, choose what to throw out.", learns: "What to keep when memory is full" },
] as const;
export type GameId = (typeof GAMES)[number]["id"];
export const findGame = (id: string) => GAMES.find((game) => game.id === id);
