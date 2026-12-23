# System Design Simulator: build plan

## Context

You want to learn system design the way a senior engineer does: build an architecture, push traffic through it, watch it break, fix it, and understand why. It must run from basic (one server) to advanced (Hotstar, YouTube), and show real AWS services with logos and what each one solves, so they are easy to remember. No AWS account is involved. The project folder is empty, so this is a new Next.js app using pnpm.

**Success:** you can open a lesson, see a failure, fix it by dragging or clicking, and explain afterwards which service solved it and why.

**Decided by you:** Next.js, pnpm, AWS logos with descriptions, guided lessons plus an always-open sandbox, Vitest, light diagram-board look.

**My calls (correct any of these):**
- Coach mode is on by default: it names the problem, explains it and offers one-click fixes. A "Hide hints" switch lets you diagnose alone.
- Everything runs in the browser: no backend, login or database. Work saves in the browser and exports as a file.
- Numbers are labelled teaching values. They show correct *behaviour*, not AWS quotas or bills.
- Designed for laptop screens. On phones, you can read lessons and services and watch simulations, but not edit them.

**Not included:** real AWS deployment, accounts, multi-user editing, Terraform export.

## Approach

One simulation engine powers everything: sandbox, lessons, ready-made architectures and the small demo on each service page.

I chose a **flow model** (each tick calculates requests per second through every part) over simulating each request. Individual requests are more literal but cannot reach millions of users in a browser. Scripted animations would be simpler, but would not respond truthfully to your changes.

## What you will see

```
┌ Lessons | Sandbox | Architectures | AWS Services | Quiz ──── AWS ⇄ Open source ┐
├───────────┬──────────────────────────────────────────────┬─────────────────────┤
│ PARTS     │  [Users]→[Route 53]→[CloudFront]→[ALB]       │ Amazon ElastiCache  │
│ search    │                              ↙   ↘           │ Solves: slow,       │
│ Edge      │                         [EC2 ×3] [EC2 ×3]    │ repeated DB reads   │
│ Compute   │                              ↓               │ Nodes  [-] 2 [+]    │
│ Data      │                 [ElastiCache] → [Aurora 94%] │ Hit rate ───●── 85% │
│ Messaging │                                              │ [Kill one] [Remove] │
│ Security  ├──────────────────────────────────────────────┤ COACH               │
│ Observe   │ Traffic ──●── 50K/s  [Spike][Bots][Kill AZ]  │ DB is overloaded.   │
│           │ Success 97% · p95 420ms · Cost · ▶ ⏸ 1x 4x   │ Why? [Add replica]  │
└───────────┴──────────────────────────────────────────────┴─────────────────────┘
```

- Drag a part onto the canvas or click it to add it. Drag between parts to connect. Undo, redo, delete, auto-arrange.
- Moving dots show traffic: normal, video/static, writes and bots differ in colour **and** shape. Amber and red are kept for trouble.
- Every part shows its logo, name, instance count and load. The side panel changes instances, size, cache hit rate, replicas, shards and rules.
- **AWS ⇄ Open source switch:** relabels the same design, for example ElastiCache ⇄ Redis, MSK ⇄ Kafka, ALB ⇄ Nginx. This teaches the concept behind the brand.

## Simulation rules

Each tick, traffic flows through the graph in order. Connections that would form a loop are refused with an explanation. Traffic has four classes: `read`, `write`, `media`, `bot`.

| Behaviour | Rule |
|---|---|
| Load | arriving traffic ÷ (capacity per instance × healthy instances) |
| Slowdown | response time rises sharply as load nears 100%, with a cap |
| Overload | traffic above capacity fails and counts as errors |
| Load balancer | splits over healthy targets; each connection has an editable weight |
| CDN / cache | hits are answered there; only misses continue. An app connected to both a cache and a database checks the cache first |
| Database | writes hit the primary; replicas add read capacity; shards add write capacity |
| Queue / stream | absorbs bursts; backlog grows or drains with consumer speed; Kafka parallelism is limited by partitions |
| Auto scaling | adds instances after a start-up delay, removes them after a cooldown |
| Bots | WAF and rate limiting drop a share of bots, plus a small share of real users if set too strictly |
| Retries | failed calls return as extra load (retry storm); a circuit breaker stops that |
| Failure | kill an instance, a zone or a cache, and watch where traffic goes |

Outputs: success rate, average and estimated p95 response time, load per part, backlog, bots blocked, illustrative cost, and the current bottleneck. The engine is plain TypeScript with a seeded random source, so results repeat exactly.

## Learning content

**Services (about 40), in one catalogue.** Each has: logo, one-line meaning, the problem it solves, an everyday analogy, how it works, when to use it, when *not* to, open-source equivalent, common mistake, and a **Without / With demo** running on the real engine.

- **Edge:** Route 53, CloudFront, Global Accelerator, API Gateway, Elastic Load Balancing
- **Security:** WAF, Shield, Cognito, IAM, KMS, Secrets Manager
- **Compute:** EC2, Auto Scaling, Lambda, ECS, EKS, Fargate
- **Data:** S3, RDS, Aurora, DynamoDB, DocumentDB, Keyspaces, ElastiCache, OpenSearch, Redshift, Athena, Glue
- **Messaging:** SQS, SNS, EventBridge, MSK, Kinesis, Step Functions
- **Media / AI:** MediaLive, MediaConvert, MediaPackage, Personalize
- **Observe:** CloudWatch, X-Ray

Services without a traffic effect (IAM, KMS and similar) get a short interactive explanation instead of a fake load simulation.

**Lessons (16).** Each follows: goal → watch it break → you fix it → why it worked → trade-off → one recall question. A lesson passes on measured results, so any valid fix counts.

1. One server: client, server, database
2. Bigger server vs more servers
3. Load balancing and health checks
4. Caching with Redis; what happens when the cache dies
5. CDN for images and video
6. Read replicas
7. Sharding and hot keys
8. Auto scaling and why it can be too late for a spike
9. Bots and DDoS: reverse proxy, WAF, rate limiting
10. Queues for slow work
11. Kafka: partitions, consumer groups, lag
12. Microservices and API gateway
13. Retry storms, timeouts, circuit breakers
14. Event sourcing and CQRS
15. Multi-zone and multi-region failure
16. Capstone: survive a live cricket final

**Concept demos (5)** for ideas that traffic flow cannot show: load-balancing algorithms, consistent hashing, cache eviction, Kafka partitions, and event sourcing (append events, replay them, rebuild a balance).

**Ready-made architectures (11)**, each with a walkthrough, preset events and suggested experiments:
- *Styles:* monolith, three-tier, microservices, serverless, event-driven, CQRS + event sourcing
- *Products:* Hotstar-style live streaming, YouTube-style upload and playback, e-commerce flash sale, chat, ride-hailing

Products are labelled "inspired by". Any public scale figure gets a linked source; otherwise it is marked illustrative.

**Quiz:** logo → what it solves, and problem → which service. Missed cards come back sooner.

## Technical design

**Libraries (approval of this plan covers these):** `next`, `react`, `typescript`, `tailwindcss`, `@xyflow/react` (canvas), `zustand` (state), and for development `vitest`, `@aws-icons/svg`, `simple-icons`. Small charts are hand-written SVG. Versions are pinned by the lockfile. If the latest TypeScript is not supported by Next.js, use the version `create-next-app` selects.

**Logos:** I confirmed the file names for the main AWS services in the icon package's repository, and that logos exist for Kafka, Redis, Nginx, PostgreSQL, Cassandra and others. A script copies only the needed files into `public/icons`. AWS says its icons may be used to create architecture diagrams; the page gives no formal licence. The app will carry a "not affiliated with AWS" notice. Check AWS's terms before any commercial launch.

```
src/app/            page (home), learn/[lesson], sandbox, architectures/[id], services/[id], quiz
src/engine/         types, graph, simulate, behaviours/*, autoscale, metrics, diagnose  (no React)
src/content/        services, lessons, architectures, quiz   (typed data)
src/components/     canvas/, inspector/, coach/, traffic/, demos/, ui/
src/store/          simulator store, undo history, save/import
scripts/            copy-icons, check-content
tests/              engine, content, store
```

Key rules:
- A part's **kind** (cache, queue, database) controls behaviour; its **service** (ElastiCache, Redis) is only name, logo and text. New services therefore need no engine changes.
- `diagnose` returns problem, evidence, reason and fixes. A fix is an ordinary edit, so it can be undone.
- Live metrics are stored apart from canvas positions, so ticks do not redraw the whole board.
- Dots per connection are capped. "Reduce motion" shows numbers and line thickness instead.
- Imported files are treated as untrusted: size limit, strict checks, unknown fields rejected, no raw HTML.
- Keyboard users can add, select, connect and adjust parts without dragging.

## Build order

Each stage ends in something usable and passes its checks before the next starts.

1. **Foundation:** save this plan as `docs/superpowers/specs/2026-12-23-system-design-simulator-design.md`, `git init`, create the app, Vitest, logo script, visual style.
2. **Engine:** tests first, then simulation rules, metrics and diagnosis.
3. **Sandbox:** canvas, parts list, side panel, traffic controls, attacks and failures, coach, save/undo/export.
4. **Services:** catalogue, service pages, Without / With demos, AWS ⇄ Open source switch.
5. **Lessons:** lesson player, 16 lessons, 5 concept demos.
6. **Architectures and quiz:** 11 architectures, walkthroughs, quiz.
7. **Finish:** accessibility, speed, small screens, full review.

**How I will work:** `senior-implement` leads. Your instructions name `test-writer`, `backend-dev`, `frontend-dev`, `plan-reviewer` and `security-reviewer`, but these agents are not installed here. I will write tests before code myself, and use fresh general-purpose agents for the plan and security reviews. AWS descriptions are checked against AWS documentation, and Next.js usage against its bundled docs. Commits stay local; nothing is pushed or published.

## Verification

- **Engine tests:** traffic in = served + failed + blocked + queued; 90% cache hits cut database reads by 90%; doubling servers halves load; losing the cache overloads the database; backlog drains at the expected rate; autoscaling respects its delay; WAF reduces bots; the same seed gives the same result.
- **Lesson tests:** every lesson starts failing, and its reference solution passes.
- **Content checks:** every service has all fields, a logo file and a valid demo; every architecture loads without errors and is stable at normal traffic.
- **Real browser (Playwright), with screenshots:** drag, click-to-add and connect; raise traffic until failure, then apply a fix and see recovery; launch bots, add WAF; kill a zone; save, reload and import; complete lesson 1; open every architecture and service page with no console errors.
- **Speed:** the largest architecture stays smooth at 4x speed; I will report the measured frame rate.
- **Every stage:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, with real output shown. `pnpm audit` clean of high and critical issues before finishing.
