# Breakpoint

A system design simulator for learning. Build a system, send it traffic, watch it break, fix it, and see why the fix worked. It runs entirely in the browser: no account, no AWS access, no server.

## Run it

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000.

## What is inside

| Page | What you do there |
|---|---|
| Lessons | 16 guided lessons, from one server to a live cricket final. Each one breaks, and you repair it step by step |
| Sandbox | Build anything. Drag or click to add parts, connect them, raise traffic, send bots, lose a zone |
| Architectures | 11 complete systems with a tour and experiments, including live streaming and video |
| Games | Four short games: survive waves of traffic, find what broke, be the load balancer, beat the cache |
| Services | 40 AWS services: what each solves, an analogy, and a demo with and without it |
| Quiz | Services you miss come back sooner |

The switch at the top changes AWS names into common tools with the same job, such as ElastiCache into Redis.

## How the code is arranged

- `src/engine`: the simulation. Plain TypeScript, no React. The same input always gives the same result.
- `src/design`: building, editing, arranging and grading a design.
- `src/content`: services, lessons, architectures and quiz, as typed data.
- `src/games`: the rules of each game, without any screens.
- `src/store`: state, undo, and reading saved files (treated as untrusted).
- `src/components`, `src/app`: the interface.

A part's **kind** (cache, queue, database) decides how it behaves. Its **service** (ElastiCache, Redis) is only a name, logo and text, so adding a service with a known kind needs no engine change.

## Check your changes

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
```

The tests also check the content: every lesson must fail at the start and pass with its own solution. After adding a service with a new logo, run `pnpm icons`.

## About the numbers

Speeds, limits and prices are simplified teaching values. They show correct behaviour, not AWS quotas or bills. Product architectures are inspired by well-known services and do not describe their real internals. This project is not affiliated with AWS. Check the owners' terms for the logos before any commercial use.
