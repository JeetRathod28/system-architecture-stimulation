import { arrange, build } from "@/design/build";
import { applyEdits } from "@/design/edits";
import type { Check, Lesson } from "./lesson-types";
import { GUIDES } from "./lesson-steps";

const reads = { writeShare: 0, mediaShare: 0 };
const mixed = { writeShare: 0.1, mediaShare: 0 };
const writes = { writeShare: 1, mediaShare: 0 };

const works = (from: number, to: number, label = "At least 99% of requests succeed"): Check => ({ label, measure: "success", atLeast: 0.99, from, to });
const costs = (atMost: number, from: number, to: number): Check => ({ label: `Costs no more than $${atMost.toFixed(2)} per hour`, measure: "cost", atMost, from, to });
const keepsDatabase = (from: number, to: number): Check => ({ label: "The database is still used", measure: "databaseWork", atLeast: 1, from, to });

const oneServer = build({ users: ["users", mixed], app: "ec2", db: "rds" }, "users > app > db");
const growing = build({ users: ["users", mixed], app: "ec2", db: ["aurora", { replicas: 2 }] }, "users > app > db");
const noBalancer = build({ users: ["users", mixed], app: ["ec2", { instances: 3 }], db: "rds" }, "users > app > db");
const readHeavy = build({ users: ["users", reads], lb: "elb", app: ["ec2", { instances: 27 }], db: "rds" }, "users > lb > app > db");
const mediaHeavy = build({ users: ["users", { writeShare: 0.05, mediaShare: 0.7 }], lb: "elb", app: ["ec2", { instances: 5 }], db: "rds" }, "users > lb > app > db");
const lowHits = build({ users: ["users", reads], lb: "elb", app: ["ec2", { instances: 30 }], cache: ["elasticache", { hitRate: 0.3 }], db: "rds" }, "users > lb > app > cache; app > db");
const hotShard = build({ users: ["users", writes], lb: "elb", app: ["ec2", { instances: 27 }], db: ["rds", { shards: 12, hotKey: 0.7 }] }, "users > lb > app > db");
const scaling = build({ users: ["users", mixed], lb: "elb", app: ["ec2", { instances: 2, minInstances: 2, autoScale: true }], db: ["aurora", { replicas: 1 }] }, "users > lb > app > db");
const attacked = build({ users: ["users", mixed], lb: "elb", app: ["ec2", { instances: 3 }], db: "rds" }, "users > lb > app > db");
const slowWork = build({ users: ["users", writes], lb: "elb", app: ["ec2", { instances: 4 }], jobs: ["workers", { instances: 4 }] }, "users > lb > app > jobs");
const kafka = build({ users: ["users", writes], lb: "elb", app: ["ec2", { instances: 7 }], log: ["msk", { partitions: 2 }], readers: ["workers", { instances: 10 }] }, "users > lb > app > log > readers");
const manyServices = build({ users: ["users", mixed], accounts: "ecs", orders: "ecs", catalogue: "ecs", db: ["aurora", { replicas: 1 }] }, "users > accounts > db; users > orders > db; users > catalogue > db");
const storm = build({ users: ["users", reads], lb: "elb", app: ["ec2", { instances: 20, retries: 3 }], db: "rds" }, "users > lb > app > db");
const oneModel = build({ users: ["users", { writeShare: 0.2, mediaShare: 0 }], lb: "elb", app: ["ec2", { instances: 25 }], db: ["rds", { size: 2 }] }, "users > lb > app > db");
const oneZone = build({ users: ["users", mixed], lb: "elb", app: ["ec2", { instances: 6 }], db: ["aurora", { zones: 1 }] }, "users > lb > app > db");
const stadium = build({ users: ["users", { writeShare: 0.02, mediaShare: 0.9 }], lb: "elb", app: ["ec2", { instances: 10 }], db: "rds", files: "s3" }, "users > lb > app > db; app > files");

const LESSON_TEXTS: Omit<Lesson, "steps" | "culprit" | "solution">[] = [
  {
    id: "one-server", title: "One server, one database", level: "Basic",
    goal: "Read the board: find the part that is full, and see why everything slows down before it fails.",
    story: [
      "Your shop has just launched. One server ({ec2}) runs the code and one database ({rds}) remembers the orders. It is a perfectly good first design.",
      "At 15 seconds, a newspaper writes about you and visits jump from 200 to 800 per second. One server handles about 500.",
    ],
    hint: "Click the red part. One setting makes a single server stronger.",
    services: ["ec2", "rds"], design: oneServer, traffic: { usersRps: 200, botRps: 0 },
    schedule: [{ at: 15, event: { type: "traffic", usersRps: 800 } }], timeline: "Traffic goes from 200 to 800 per second at 0:15.", duration: 50,
    checks: [works(25, 50), costs(1.5, 25, 50), keepsDatabase(25, 50)],
    why: "The server was the bottleneck: the first part to reach 100%. The database was nowhere near full, so improving it would have changed nothing. Always fix the bottleneck first.",
    tradeoff: "A bigger server is the quickest fix and needs no new design. But it is still one machine, and one day there is no bigger size.",
    recall: { question: "A site is slow. The server is at 40% and the database at 100%. What do you improve?", options: ["The server", "The database", "Both equally"], answer: 1, explain: "Only the bottleneck limits the system. Speeding up anything else is wasted money." },
  },
  {
    id: "bigger-or-more", title: "Bigger server, or more servers?", level: "Basic",
    goal: "Explain vertical and horizontal scaling, and why growth ends in 'more servers'.",
    story: [
      "Business is good: 6,000 requests every second. Your old trick was a bigger server, which engineers call vertical scaling.",
      "Try it. The largest size here is 8×, which handles about 4,000.",
    ],
    hint: "Several servers need one shared address. Something must stand in front of them.",
    services: ["ec2", "elb"], design: growing, traffic: { usersRps: 1000, botRps: 0 },
    schedule: [{ at: 15, event: { type: "traffic", usersRps: 6000 } }], timeline: "Traffic goes from 1,000 to 6,000 per second at 0:15.", duration: 50,
    checks: [works(25, 50), costs(5, 25, 50), keepsDatabase(25, 50)],
    why: "Adding servers (horizontal scaling) has no size limit. Each one takes a share, and the load balancer hides how many there are.",
    tradeoff: "Any server may now answer any request, so none may keep private memory of a user. Sessions move to a cache or database. We say the servers become stateless.",
    recall: { question: "What must be true before you can add servers freely?", options: ["Each server remembers its own users", "Servers are stateless", "Servers are the biggest size"], answer: 1, explain: "If a server keeps user data in memory, the next request may land on a server that has never seen that user." },
  },
  {
    id: "load-balancing", title: "Load balancers and health checks", level: "Basic", concept: "load-balancing",
    goal: "Say what a load balancer does besides spreading traffic.",
    story: [
      "Someone bought three servers but forgot the load balancer. Users only know the first address, so two servers sit idle.",
      "To make it worse, one server crashes at 25 seconds.",
    ],
    hint: "Put a load balancer in front. Then check that enough servers remain after one dies.",
    services: ["elb", "ec2"], design: noBalancer, traffic: { usersRps: 900, botRps: 0 },
    schedule: [{ at: 25, event: { type: "failKind", kind: "service" } }], timeline: "One server crashes at 0:25.", duration: 60,
    checks: [works(10, 25, "99% succeed before the crash"), works(40, 60, "99% succeed after the crash"), costs(1.8, 10, 60), keepsDatabase(10, 60)],
    why: "The load balancer spreads requests and keeps testing each server. When one stops answering, it sends traffic to the others. This is also a reverse proxy: users talk to it, and never see your servers.",
    tradeoff: "You need spare capacity. If two servers run at 90% and one dies, the other gets 180%. Plan for N+1: enough servers after losing one.",
    recall: { question: "Three servers each run at 80%. One dies. What happens?", options: ["The other two reach about 120% and fail", "Nothing, that is what the balancer is for", "Traffic waits for a repair"], answer: 0, explain: "The same work is shared by two: 240% ÷ 2 = 120%. Health checks need spare capacity to be useful." },
  },
  {
    id: "caching", title: "Caching, and the day the cache dies", level: "Basic", concept: "cache-eviction",
    goal: "Explain cache-aside, hit rate, and why a cache can hide a dangerous dependency.",
    story: [
      "8,000 people per second look at the same few products. Every view asks the database, which can answer about 2,000.",
      "Remember popular answers in memory. But one cache machine will fail at 40 seconds, so plan for that too.",
    ],
    hint: "Connect {elasticache} to the servers, next to the database. Look at its number of nodes.",
    services: ["elasticache", "rds"], design: readHeavy, traffic: { usersRps: 8000, botRps: 0 },
    schedule: [{ at: 40, event: { type: "failKind", kind: "cache" } }], timeline: "One cache node fails at 0:40.", duration: 80,
    checks: [works(10, 40, "99% succeed in normal use"), works(50, 80, "99% succeed after a cache node fails"), costs(5, 10, 80), keepsDatabase(10, 80)],
    why: "The app checks the cache first and asks the database only on a miss. At an 85% hit rate the database sees 15% of the reads. The second node keeps those answers when the first one fails.",
    tradeoff: "Cached answers can be out of date. You choose how old is acceptable by setting an expiry time (TTL).",
    recall: { question: "Your hit rate falls from 95% to 90%. What happens to database reads?", options: ["They rise by 5%", "They double", "Nothing noticeable"], answer: 1, explain: "Misses go from 5% to 10%, so the database gets twice the reads. Small changes in hit rate matter a lot." },
  },
  {
    id: "cdn", title: "A CDN for images and video", level: "Basic",
    goal: "Know which work should never reach your servers.",
    story: [
      "Your shop now has large photos. 70% of all requests are for images, and each costs your servers about four times a normal request.",
      "Those images are the same for every visitor.",
    ],
    hint: "Put something between the users and your load balancer that keeps copies of files.",
    services: ["cloudfront", "s3"], design: mediaHeavy, traffic: { usersRps: 1500, botRps: 0 }, schedule: [],
    timeline: "Steady traffic of 1,500 per second.", duration: 40,
    checks: [works(10, 40), costs(1.5, 10, 40), keepsDatabase(10, 40)],
    why: "The CDN answers most image requests from a location near the user. It is faster because of distance, and your servers get back to work only they can do.",
    tradeoff: "When you change an image, old copies stay until they expire. The common trick is a new file name for each version, such as logo-v2.png.",
    recall: { question: "Which response is a poor fit for a CDN?", options: ["A product photo", "A page showing your bank balance", "A JavaScript file"], answer: 1, explain: "It is different for each person and must be current. Caching it could even show it to someone else." },
  },
  {
    id: "read-replicas", title: "Read replicas", level: "Intermediate",
    goal: "Know when copies of a database help, and what 'eventual consistency' feels like.",
    story: [
      "Every user has a personal feed, so the same answer is rarely asked for twice. Your cache hits only 30% of the time.",
      "The database still receives thousands of reads per second.",
    ],
    hint: "The remaining work is all reading. Let copies of the database share it.",
    services: ["rds", "aurora"], design: lowHits, traffic: { usersRps: 9000, botRps: 0 }, schedule: [],
    fixed: { note: "The cache hit rate stays at 30%, because every feed is different.", settings: { cache: { hitRate: 0.3 } } },
    timeline: "Steady traffic of 9,000 reads per second.", duration: 40,
    checks: [works(10, 40), costs(7, 10, 40), keepsDatabase(10, 40)],
    why: "All writes go to the primary, which copies them to the replicas. Reads can go to any copy, so five replicas give about six times the reading power.",
    tradeoff: "Copying takes a moment. A user may save a comment, reload, and not see it. A common fix is to send people to the primary for their own recent changes.",
    recall: { question: "Your database is overloaded by writes. Will read replicas help?", options: ["Yes, work is shared", "No, every write still goes to the primary", "Only with a cache"], answer: 1, explain: "Replicas even repeat every write themselves. For writes you need batching, a queue, a bigger primary or shards." },
  },
  {
    id: "sharding", title: "Sharding and hot keys", level: "Advanced", concept: "consistent-hashing",
    goal: "Explain how to split data, and why the choice of key decides everything.",
    story: [
      "You store 8,000 game scores every second. That is too much writing for one primary, so the data is split into 12 shards by country.",
      "Most of your players live in one country. One shard is on fire, and eleven are asleep.",
    ],
    hint: "Find 'Hot key' on the database. A key such as the player's id spreads the data evenly. Then check that there are enough shards.",
    services: ["dynamodb", "rds"], design: hotShard, traffic: { usersRps: 8000, botRps: 0 }, schedule: [],
    timeline: "Steady traffic of 8,000 writes per second.", duration: 40,
    checks: [works(10, 40), costs(12, 10, 40), { label: "All 8,000 scores per second are saved", measure: "databaseWork", atLeast: 7900, from: 10, to: 40 }],
    why: "A shard key with many different values, used evenly, spreads writes over every shard. More shards cannot fix a bad key: the hot value still lives in one place.",
    tradeoff: "'Top 10 players worldwide' must now ask every shard and merge the answers. Changing the key later means moving the data, so shard only when simpler fixes run out.",
    recall: { question: "You shard chat messages by today's date. What goes wrong?", options: ["All of today's writes hit one shard", "Old messages are lost", "Nothing, dates are unique"], answer: 0, explain: "Everyone writes today's messages today. A conversation id would spread them." },
  },
  {
    id: "auto-scaling", title: "Auto scaling, and why it can be late", level: "Intermediate",
    goal: "Choose between reacting to traffic and preparing for it.",
    story: [
      "Auto scaling is on, with 2 to 20 servers. It saves money at night. Tonight a TV advert airs at 40 seconds.",
      "Traffic will jump tenfold in one moment, and a new server needs a minute to start.",
    ],
    hint: "You know when the advert airs. What if enough servers were already running?",
    services: ["auto-scaling", "ec2"], design: scaling, traffic: { usersRps: 300, botRps: 0 },
    schedule: [{ at: 40, event: { type: "traffic", usersRps: 3000 } }], timeline: "Traffic jumps from 300 to 3,000 per second at 0:40.", duration: 120,
    checks: [works(40, 120, "99% succeed from the first second of the advert"), costs(3.5, 40, 120), keepsDatabase(40, 120)],
    why: "Auto scaling reacts after the load has risen. For a known event you raise the minimum beforehand, which is called pre-warming. Live-sports platforms do this before big matches.",
    tradeoff: "You pay for idle servers for a while. For gradual changes, plain auto scaling is cheaper and good enough.",
    recall: { question: "Which event is auto scaling worst at?", options: ["A slow rise during the morning", "A push message sent to 10 million phones", "Quiet nights"], answer: 1, explain: "Everyone arrives within seconds, long before new servers are ready." },
  },
  {
    id: "bots", title: "Bots, reverse proxies and firewalls", level: "Intermediate",
    goal: "Protect a system in layers, without hurting real people.",
    story: [
      "400 real customers per second are shopping. At 10 seconds a bot network starts copying your prices at 3,000 requests per second.",
      "You could buy more servers for the bots. The budget says no.",
    ],
    hint: "Stop bots before the load balancer. Then find the strictest rule that blocks no real people.",
    services: ["waf", "shield", "elb"], design: attacked, traffic: { usersRps: 400, botRps: 0 },
    schedule: [{ at: 10, event: { type: "bots", botRps: 3000 } }], timeline: "3,000 bot requests per second arrive at 0:10.", duration: 50,
    checks: [works(20, 50, "99% of real customers succeed"), { label: "Fewer than 0.5% of real customers are blocked", measure: "usersBlocked", atMost: 0.005, from: 20, to: 50 }, costs(1.3, 20, 50), keepsDatabase(20, 50)],
    why: "Defence works in layers. {shield} absorbs floods of raw network traffic. {waf} reads web requests and blocks suspicious ones. The load balancer, a reverse proxy, hides your servers. Each layer leaves less for the next.",
    tradeoff: "Every rule is a guess. Too loose lets bots in, too strict blocks customers. Run new rules in count-only mode first and look at what they would have blocked.",
    recall: { question: "An office of 500 people shares one IP address. What can a strict per-address limit do?", options: ["Block all of them", "Nothing", "Speed them up"], answer: 0, explain: "To the firewall they look like one very busy visitor. Limits per account or token are fairer." },
  },
  {
    id: "queues", title: "Queues for slow work", level: "Intermediate",
    goal: "Separate 'accepted' from 'done', and explain why that protects a system.",
    story: [
      "After each order, workers create a PDF invoice. It is slow, and the customer waits for it.",
      "At 15 seconds a sale brings five times the orders for 20 seconds. The workers cannot keep up, and orders fail.",
    ],
    hint: "Customers do not need the invoice right now. Put a waiting line in front of the workers.",
    services: ["sqs"], design: slowWork, traffic: { usersRps: 200, botRps: 0 },
    schedule: [{ at: 15, event: { type: "spike", multiplier: 5, seconds: 20 } }], timeline: "A 5× spike from 0:15 to 0:35.", duration: 130,
    checks: [works(15, 35, "99% succeed during the sale"), { label: "Customers get a reply within 150 ms", measure: "latency", atMost: 150, from: 15, to: 35 }, { label: "All invoices are finished by the end", measure: "backlog", atMost: 50, from: 120, to: 130 }, { label: "Workers still make the invoices", measure: "workerWork", atLeast: 190, from: 120, to: 130 }, costs(1.6, 15, 130)],
    why: "The queue takes the order at once and workers follow at their own pace. The burst becomes a line that shrinks later, instead of errors now. This is called load levelling.",
    tradeoff: "The work is finished later, so the screen must say 'we are preparing your invoice'. A message may also be delivered twice, so making the same invoice again must be harmless (idempotent).",
    recall: { question: "A queue keeps growing all day and never shrinks. What does it mean?", options: ["The queue is broken", "Workers are permanently too slow", "That is normal"], answer: 1, explain: "A queue smooths bursts. It cannot fix a steady shortage: average work in must be below average work out." },
  },
  {
    id: "kafka", title: "Kafka: partitions, consumers and lag", level: "Advanced", concept: "kafka-partitions",
    goal: "Explain partitions, consumer groups and lag, and size them.",
    story: [
      "Every click becomes an event in Kafka: 2,000 per second. Ten consumers read them, and each can handle 100.",
      "Lag, the number of unread events, keeps growing. Adding consumers changes nothing. Why?",
    ],
    hint: "Kafka gives each partition to one consumer in a group. Count the partitions, then count the consumers you need.",
    services: ["msk", "kinesis"], design: kafka, traffic: { usersRps: 2000, botRps: 0 }, schedule: [],
    timeline: "Steady traffic of 2,000 events per second.", duration: 60,
    checks: [works(10, 60), { label: "Lag stays under 100 events", measure: "backlog", atMost: 100, from: 30, to: 60 }, { label: "Consumers process every event", measure: "workerWork", atLeast: 1990, from: 30, to: 60 }, costs(7, 10, 60)],
    why: "Order is guaranteed inside one partition, so only one consumer of a group may read it. With 2 partitions, 8 of your 10 consumers had nothing to do. Partitions set the limit, and consumers use it.",
    tradeoff: "More partitions cost more, and events are ordered only within one. Events that must stay in order need the same key, such as the order id.",
    recall: { question: "A topic has 6 partitions and a group has 9 consumers. How many are working?", options: ["9", "6", "3"], answer: 1, explain: "Each partition goes to one consumer in the group. The other three wait as spares." },
  },
  {
    id: "microservices", title: "Microservices and the API gateway", level: "Intermediate",
    goal: "Say what splitting an app gives you, and what it costs.",
    story: [
      "The shop was split into three services so that teams can release separately. But phones call each service directly at a fixed address.",
      "At 20 seconds one of them crashes, and a third of all requests fail.",
    ],
    hint: "Give clients one front door that knows every service. Then run more than one copy of each.",
    services: ["api-gateway", "ecs", "eks"], design: manyServices, traffic: { usersRps: 900, botRps: 0 },
    schedule: [{ at: 20, event: { type: "failKind", kind: "service" } }], timeline: "One copy of the first service crashes at 0:20.", duration: 60,
    checks: [works(10, 20, "99% succeed before the crash"), works(35, 60, "99% succeed after the crash"), costs(4, 10, 60), keepsDatabase(10, 60)],
    why: "The gateway gives clients one address, checks identity once, and finds healthy copies of each service. Behind it, you can move, split and scale services without changing any app.",
    tradeoff: "A function call became a network call: slower, and able to fail. A small team often moves faster with one well-organised app (a monolith). Split when teams, not fashion, need it.",
    recall: { question: "What is the best reason to split a monolith?", options: ["Microservices are always faster", "Teams block each other, or parts need different scaling", "The code is untidy"], answer: 1, explain: "Splitting adds network calls and operations work. Untidy code split up is still untidy, only further apart." },
  },
  {
    id: "retry-storm", title: "Retry storms and circuit breakers", level: "Advanced",
    goal: "Explain how a system can stay down after the cause is gone.",
    story: [
      "The database runs at 85%, which is fine. Your code retries each failed call three times, which sounds sensible.",
      "At 15 seconds there is a 10-second spike. Watch what happens after it ends.",
    ],
    hint: "The spike is over, but failures cause retries and retries cause failures. Something must stop calling for a moment.",
    services: ["ec2", "rds"], design: storm, traffic: { usersRps: 1700, botRps: 0 },
    schedule: [{ at: 15, event: { type: "spike", multiplier: 3, seconds: 10 } }], timeline: "A 3× spike from 0:15 to 0:25.", duration: 90,
    checks: [works(5, 15, "99% succeed before the spike"), works(60, 90, "The system recovers after the spike"), costs(3, 5, 90), keepsDatabase(60, 90)],
    why: "Each failure created up to three more calls, so the database faced over twice its normal load even after the spike. A circuit breaker stops the calls for a moment, the database recovers, and normal service returns.",
    tradeoff: "While the breaker is open, some requests fail at once, so prepare a simple fallback. Retries are still useful for small blips: use few, wait longer each time, and add randomness (backoff with jitter).",
    recall: { question: "Why add random waiting time (jitter) to retries?", options: ["To save money", "So all clients do not retry in the same instant", "To hide errors"], answer: 1, explain: "Clients that failed together would otherwise return together, making a new spike each time." },
  },
  {
    id: "event-sourcing", title: "Event sourcing and CQRS", level: "Advanced", concept: "event-sourcing",
    goal: "Explain storing facts instead of current values, and separate models for writing and reading.",
    story: [
      "One database does everything. 1,600 writes per second need strict checks, while 6,400 reads per second want fast lists.",
      "Every index that helps reading slows down writing. The two jobs are fighting.",
    ],
    hint: "Give writes their own service, which records events in Kafka. Let workers build a second database just for reading. Click a connection line to choose what it carries.",
    services: ["msk", "dynamodb", "eventbridge"], design: oneModel, traffic: { usersRps: 8000, botRps: 0 }, schedule: [],
    timeline: "Steady traffic of 8,000 per second, 20% of it writes.", duration: 60,
    checks: [works(20, 60), { label: "Lag stays under 100 events", measure: "backlog", atMost: 100, from: 20, to: 60 }, { label: "At least 7,900 reads and writes per second reach a database", measure: "databaseWork", atLeast: 7900, from: 20, to: 60 }, costs(12, 20, 60)],
    why: "Event sourcing stores each change as a fact that is never edited: 'item added', 'order paid'. The current state is all facts replayed. CQRS then builds separate views from those facts, each shaped for its own questions. Reading and writing now scale apart.",
    tradeoff: "The read view is slightly behind. Old events live forever, so their format must be handled with care. Use it where history matters, such as payments or orders, and not for every table.",
    recall: { question: "In event sourcing, a customer's balance is wrong because of a bug. What can you do?", options: ["Fix the code and replay the events", "Nothing, the old value was overwritten", "Restore last night's backup"], answer: 0, explain: "The facts are still there. Replaying them with corrected code rebuilds the right balance." },
  },
  {
    id: "failure", title: "Surviving a lost zone and a lost region", level: "Advanced",
    goal: "Design for failure at each size: server, zone, region.",
    story: [
      "Everything runs in one data centre (a zone). At 20 seconds it loses power. It returns at 75 seconds.",
      "At 80 seconds a whole region goes dark. Both have happened to real cloud users.",
    ],
    hint: "First spread servers and the database over zones. Then build a copy in region B and let {route-53} choose a healthy one.",
    services: ["route-53", "aurora", "elb"], design: oneZone, traffic: { usersRps: 1500, botRps: 0 },
    schedule: [{ at: 20, event: { type: "zone", down: true } }, { at: 75, event: { type: "zone", down: false } }, { at: 80, event: { type: "region", down: true } }],
    timeline: "A zone is lost from 0:20 to 1:15. Region A is lost at 1:20.", duration: 125,
    checks: [works(50, 75, "99% succeed 30 seconds after losing a zone"), works(100, 125, "99% succeed 20 seconds after losing region A"), costs(6, 5, 125), keepsDatabase(100, 125)],
    why: "Zones protect you from a data-centre failure and are cheap to use, so nearly every serious system does. A second region protects you from much rarer, larger failures, and lets you serve users nearby.",
    tradeoff: "Two regions cost about double. Data must be copied across a long distance, so either writes wait or the copy is slightly behind. Decide how much data you may lose (RPO) and how long you may be down (RTO).",
    recall: { question: "Your RPO is 5 minutes. What does that mean?", options: ["You must be back within 5 minutes", "You may lose at most the last 5 minutes of data", "Backups take 5 minutes"], answer: 1, explain: "RPO is about data lost, the 'point' you recover to. RTO is about time until you are running again." },
  },
  {
    id: "capstone", title: "Survive the cricket final", level: "Advanced",
    goal: "Combine everything: edge, cache, queue, scaling and failure.",
    story: [
      "You stream the final. Traffic starts at 2,000 per second. At 30 seconds the last over begins, and 200,000 arrive every second. 90% of it is video.",
      "At 70 seconds, bots attack. At 100 seconds, you lose a zone. The whole country is watching.",
    ],
    hint: "Work from the outside in: block bots, serve video from the edge, cache reads, put writes in a stream. Then add servers over three zones, before the match.",
    services: ["cloudfront", "waf", "s3", "elasticache", "msk", "dynamodb"], design: stadium, traffic: { usersRps: 2000, botRps: 0 },
    schedule: [{ at: 30, event: { type: "traffic", usersRps: 200_000 } }, { at: 70, event: { type: "bots", botRps: 50_000 } }, { at: 100, event: { type: "zone", down: true } }],
    timeline: "200,000 per second at 0:30, 50,000 bots per second at 1:10, a zone lost at 1:40.", duration: 150,
    checks: [works(35, 70, "99% succeed when the last over begins"), works(75, 100, "99% succeed during the bot attack"), works(125, 150, "99% succeed after losing a zone"), keepsDatabase(35, 150), costs(80, 35, 150)],
    why: "The CDN carries the video, so your servers see about a tenth of the traffic. The cache and the stream protect the database from reads and writes. Servers were running before the match, spread over three zones.",
    tradeoff: "This is expensive and complex, and right only for a night like this. Real teams also plan what to switch off first, such as recommendations, so that the video keeps playing. That is called graceful degradation.",
    recall: { question: "The final is on and your system is at its limit. What do you switch off first?", options: ["Video playback", "Personal recommendations", "Login"], answer: 1, explain: "Protect what people came for. A generic home page is fine for an hour, a black screen is not." },
  },
];

export const LESSONS: Lesson[] = LESSON_TEXTS.map((text) => {
  const guide = GUIDES[text.id];
  return { ...text, ...guide, solution: arrange(applyEdits(text.design, guide.steps.flatMap((step) => step.edits))) };
});

export const findLesson = (id: string) => LESSONS.find((lesson) => lesson.id === id);
