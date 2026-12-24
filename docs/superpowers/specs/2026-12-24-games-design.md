# Games tab: design

Approved by the user on 2026-12-24.

**Goal:** four short games (1 to 5 minutes) that each build one instinct. They reuse the simulator, so winning means the design is good.

| Game | Teaches | Rules live in |
|---|---|---|
| Keep It Alive | Which part fixes which problem | `src/games/survival.ts` (real engine) |
| What Broke? | Finding the real bottleneck | `src/games/cases.ts` (real engine) |
| You Are the Load Balancer | Why balancing methods differ | `src/games/balancer.ts` |
| Beat the Cache | How eviction works | `src/games/cache.ts` |

**Approaches considered:** separate mini-games on the real engine (chosen); one long story campaign (hard to pick up for five minutes); more quiz-style games (the Quiz tab covers that).

**Every game:** explained in one sentence, up to three stars, best result kept in the browser, "why you won or lost" with a link to the lesson, AWS or common names, keyboard play, reduced motion.

**Not included:** sound, accounts, online leaderboards, new libraries.

**Build order:** rules and tests, then screens, then a real-browser play-through of each game, then plan and security reviews.

**Decisions made while building**
- Both timed moments are optional: waves start when the player is ready, and the load balancer game has a "Take my time" switch.
- The load balancer game is turn-based underneath, so the player and the automatic methods face exactly the same round.
- Wrong cures in What Broke? are tested to really fail, so the game never marks a working answer as wrong.
