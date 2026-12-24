import { build } from "@/design/build";
import type { Design, SimEvent, Traffic } from "@/engine/types";

export interface Experiment {
  label: string;
  /** What to look for. */
  watch: string;
  events: SimEvent[];
}

export interface Architecture {
  id: string;
  name: string;
  group: "Styles" | "Products";
  summary: string;
  goodFor: string;
  painful: string;
  design: Design;
  traffic: Traffic;
  tour: { part: string; title: string; text: string }[];
  experiments: Experiment[];
}

const web = { writeShare: 0.1, mediaShare: 0.3 };
const spike = (multiplier: number, seconds = 40): SimEvent => ({ type: "spike", multiplier, seconds });
const fail = (partId: string, count = 1): SimEvent => ({ type: "fail", partId, count });
const zoneLost: SimEvent = { type: "zone", down: true };

const threeTier = build(
  { users: ["users", web], cdn: "cloudfront", files: "s3", lb: "elb", app: ["ec2", { instances: 4, zones: 2 }], cache: ["elasticache", { instances: 2, zones: 2 }], db: ["rds", { zones: 2, replicas: 1 }] },
  "users > cdn > files; cdn > lb > app > cache; app > db",
);

export const ARCHITECTURES: Architecture[] = [
  {
    id: "monolith", name: "Monolith", group: "Styles",
    summary: "One program does everything, with one database behind it.",
    goodFor: "New products and small teams. It is the fastest way to build, test and change direction.",
    painful: "Many teams changing one program, or one busy feature forcing you to scale all of it.",
    design: build({ users: ["users", web], app: ["ec2", { size: 4 }], db: "rds" }, "users > app > db"), traffic: { usersRps: 600, botRps: 0 },
    tour: [
      { part: "app", title: "One program", text: "Pages, orders, payments and search all live here. Calling another feature is a normal function call: instant, and it cannot time out." },
      { part: "db", title: "One database", text: "Everything is in one place, so one transaction can update an order and the stock together. You lose this comfort when you split up." },
    ],
    experiments: [
      { label: "5× traffic", watch: "The whole program is overloaded, even if only one feature is popular.", events: [spike(5)] },
      { label: "Crash the server", watch: "One copy means everything stops. A well-run monolith has several copies behind a load balancer.", events: [fail("app")] },
    ],
  },
  {
    id: "three-tier", name: "Three-tier web app", group: "Styles",
    summary: "Presentation, application and data are separate layers that scale on their own.",
    goodFor: "Most websites and business apps. If you are unsure, start here.",
    painful: "The database stays the shared limit, and the application layer can grow into one large lump.",
    design: threeTier, traffic: { usersRps: 1500, botRps: 0 },
    tour: [
      { part: "cdn", title: "Files leave early", text: "Images and scripts are served from the edge. Only real requests continue." },
      { part: "lb", title: "One front address", text: "The load balancer spreads requests and hides servers that fail their health check." },
      { part: "app", title: "Servers without memory", text: "No server stores anything about a user, so any of them can answer. You can add or remove them freely." },
      { part: "cache", title: "Popular answers", text: "The app looks here before the database." },
      { part: "db", title: "The truth", text: "One primary takes writes, and a replica helps with reads. A standby waits in another zone." },
    ],
    experiments: [
      { label: "5× traffic", watch: "Which layer turns red first? Fix that one, then try again.", events: [spike(5)] },
      { label: "Lose a zone", watch: "Half of the servers vanish. Writes pause for about 20 seconds while the standby takes over.", events: [zoneLost] },
      { label: "Lose the whole cache", watch: "All reads fall on the database at once.", events: [fail("cache", 2)] },
    ],
  },
  {
    id: "microservices", name: "Microservices", group: "Styles",
    summary: "Small services, each with its own job and its own database.",
    goodFor: "Several teams that need to release on their own, and parts with very different load.",
    painful: "Network calls fail, data is spread out, and you need strong monitoring and automation.",
    design: build({
      users: ["users", { writeShare: 0.2, mediaShare: 0 }], gateway: "api-gateway", catalogue: ["ecs", { instances: 5, zones: 2 }], cart: ["ecs", { instances: 4, zones: 2 }], orders: ["ecs", { instances: 4, zones: 2, retries: 1, breaker: true }],
      search: ["opensearch", { replicas: 1 }], carts: "dynamodb", payments: ["fargate", { instances: 6, zones: 2 }], ordersDb: ["aurora", { replicas: 1 }],
    }, "users > gateway > catalogue > search; gateway > cart > carts; gateway > orders > payments; orders > ordersDb"),
    traffic: { usersRps: 3000, botRps: 0 },
    tour: [
      { part: "gateway", title: "One front door", text: "Clients know one address. The gateway checks identity and sends each path to its service." },
      { part: "search", title: "The right database for each job", text: "The catalogue needs word search, so it uses {opensearch}. This freedom is a main benefit of splitting." },
      { part: "carts", title: "Private data", text: "Only the cart service may touch this table. Others must ask the service. Without this rule you have a 'distributed monolith'." },
      { part: "orders", title: "A service that calls a service", text: "An order needs a payment. If payments fail, orders fail, so there is a circuit breaker here." },
    ],
    experiments: [
      { label: "Break payments", watch: "Orders fail, while browsing and carts keep working. That is failure isolation.", events: [fail("payments", 6)] },
      { label: "3× traffic", watch: "Each service reaches its limit at a different time, so you scale only the one that needs it.", events: [spike(3)] },
    ],
  },
  {
    id: "serverless", name: "Serverless", group: "Styles",
    summary: "No servers to manage. Functions run on demand, and you pay per use.",
    goodFor: "Uneven traffic, small teams, and gluing cloud services together.",
    painful: "Constant heavy load costs more, first calls can be slow, and long jobs do not fit.",
    design: build({
      users: ["users", web], cdn: "cloudfront", site: "s3", api: "api-gateway", fn: "lambda", table: "dynamodb", jobs: "sqs", worker: ["lambda", { latency: 300 }],
    }, "users > cdn > site; cdn > api > fn > table; fn > jobs > worker > table"),
    traffic: { usersRps: 1000, botRps: 0 },
    tour: [
      { part: "site", title: "The website is just files", text: "A single-page app is stored in {s3} and served by the CDN. There is no web server at all." },
      { part: "fn", title: "Runs only when called", text: "Each request starts or reuses a small copy of your function. With no requests, you pay nothing for it." },
      { part: "table", title: "A database that fits", text: "{dynamodb} copes with thousands of short connections. A small SQL server would not." },
      { part: "jobs", title: "Slow work moves behind", text: "The user gets a reply while a second function does the slow part." },
    ],
    experiments: [
      { label: "10× traffic", watch: "Copies multiply within moments, and the response time jumps briefly from cold starts.", events: [spike(10)] },
      { label: "Lose a zone", watch: "Nothing much happens. The provider already runs these services in several zones.", events: [zoneLost] },
    ],
  },
  {
    id: "event-driven", name: "Event-driven", group: "Styles",
    summary: "Services announce what happened. Others react when they are ready.",
    goodFor: "One action that many systems care about, and work that need not finish at once.",
    painful: "Harder to follow and debug, and data is correct 'soon' instead of 'now'.",
    design: build({
      users: ["users", { writeShare: 0.5, mediaShare: 0 }], lb: "elb", orders: ["ecs", { instances: 4, zones: 2, writeBoth: true }], db: ["rds", { zones: 2, size: 2 }], topic: "sns",
      emailQ: "sqs", stockQ: "sqs", email: ["lambda", { latency: 200 }], stock: ["workers", { instances: 7, zones: 2 }], report: ["lambda", { latency: 100 }],
    }, "users > lb > orders > db; orders > topic > emailQ > email; topic > stockQ > stock; topic > report"),
    traffic: { usersRps: 800, botRps: 0 },
    tour: [
      { part: "orders", title: "It says what happened", text: "The order service saves the order and announces 'order placed'. It does not know who is listening." },
      { part: "topic", title: "Everyone gets a copy", text: "{sns} sends the event to each subscriber. A new subscriber needs no change to the order service." },
      { part: "stockQ", title: "A queue for each listener", text: "If the stock system is slow or down, its events wait here. The others carry on." },
      { part: "stock", title: "Working at its own pace", text: "These workers may see an event twice, so handling one again must be harmless." },
    ],
    experiments: [
      { label: "Break the stock workers", watch: "Customers notice nothing. The queue grows. Repair the workers and watch it shrink.", events: [fail("stock", 7)] },
      { label: "2× traffic", watch: "A line forms at the slowest listener instead of errors at checkout.", events: [spike(2)] },
    ],
  },
  {
    id: "cqrs", name: "CQRS and event sourcing", group: "Styles",
    summary: "Store every change as a fact, then build views made for reading.",
    goodFor: "Payments, orders and audits, where the history itself is valuable.",
    painful: "More moving parts, slightly old reads, and event formats you must support for years.",
    design: build({
      users: ["users", { writeShare: 0.2, mediaShare: 0 }], gateway: "api-gateway", commands: ["ecs", { instances: 4, zones: 2 }], queries: ["ecs", { instances: 14, zones: 2 }],
      events: ["msk", { partitions: 16 }], projector: ["workers", { instances: 16, zones: 2 }], searcher: ["workers", { instances: 16, zones: 2 }], view: "dynamodb", search: ["opensearch", { shards: 4 }],
    }, "users > gateway > commands:write; gateway > queries:read; commands > events > projector > view; events > searcher > search; queries > view"),
    traffic: { usersRps: 4000, botRps: 0 },
    tour: [
      { part: "commands", title: "Commands change things", text: "This side checks the rules ('is there enough money?') and records a fact. It never answers questions." },
      { part: "events", title: "The log is the truth", text: "Facts are added, never edited. The current state is every fact replayed in order." },
      { part: "projector", title: "Views are built from facts", text: "A projector reads events and updates a table shaped for one screen. If the table is wrong, delete it and replay." },
      { part: "search", title: "As many views as you like", text: "The same events also feed a search index. Neither view slows down writing." },
      { part: "queries", title: "Queries only read", text: "This side scales alone, and here it is more than three times larger." },
    ],
    experiments: [
      { label: "Break the projector", watch: "Writes continue. The read view stops moving and lag grows. After a repair it catches up, and nothing is lost.", events: [fail("projector", 16)] },
      { label: "2× traffic", watch: "Is it the reading side or the writing side that fills up first?", events: [spike(2)] },
    ],
  },
  {
    id: "live-streaming", name: "Live sport streaming", group: "Products",
    summary: "Inspired by services such as Hotstar: millions arrive within minutes to watch the same thing.",
    goodFor: "Studying huge, sudden and predictable peaks.",
    painful: "There is no second chance. The match will not wait for your servers to start.",
    design: build({
      users: ["users", { writeShare: 0.02, mediaShare: 0.9 }], waf: "waf", cdn: ["cloudfront", { apiHitRate: 0.4 }], video: "mediapackage", lb: "elb",
      api: ["ecs", { instances: 150, zones: 3, size: 2 }], cache: ["elasticache", { instances: 4, zones: 3 }], profiles: "dynamodb",
      events: ["msk", { partitions: 200 }], counters: ["workers", { instances: 150, zones: 3 }], stats: ["dynamodb", { shards: 20 }],
    }, "users > waf > cdn > video; cdn > lb > api > cache; api > profiles; api > events > counters > stats"),
    traffic: { usersRps: 500_000, botRps: 20_000 },
    tour: [
      { part: "cdn", title: "The CDN is the product", text: "Every viewer needs the same few seconds of video. The edge serves nearly all of it, and even some API answers, such as the score." },
      { part: "video", title: "Video origin", text: "Encoded live video is cut into short segments. The origin sees only the CDN's misses, not millions of viewers." },
      { part: "api", title: "Started before the match", text: "Servers are started early, because traffic jumps faster than they can boot. The real worry is a famous player walking out to bat." },
      { part: "cache", title: "Protecting the database", text: "Login state and entitlements ('may this user watch?') are read constantly and change rarely." },
      { part: "events", title: "Hearts, polls and viewer counts", text: "Writes go into a stream and are counted afterwards. A count that is two seconds late harms nobody." },
    ],
    experiments: [
      { label: "The last over: 3×", watch: "Requests triple, but {cloudfront} answers most of them. Watch how little reaches {ecs}, and that it still has room.", events: [spike(3)] },
      { label: "Match ends: everyone taps home", watch: "Video requests stop and API calls explode, though no new people arrived. Watch {ecs}. Many systems fail here, not during the match.", events: [{ type: "mix", mediaShare: 0.2 }] },
      { label: "Lose a zone mid-match", watch: "A third of the servers go. Is there enough left?", events: [zoneLost] },
      { label: "Bot attack", watch: "The firewall works at the edge, before anything expensive.", events: [{ type: "bots", botRps: 400_000 }] },
    ],
  },
  {
    id: "video-platform", name: "Video upload and playback", group: "Products",
    summary: "Inspired by services such as YouTube: a slow path for uploads, and a very fast path for watching.",
    goodFor: "Studying a system with two completely different kinds of work.",
    painful: "Most videos are rarely watched, so they miss the cache but must still start quickly.",
    design: build({
      viewers: ["users", { writeShare: 0.03, mediaShare: 0.8 }], uploaders: ["users", { trafficShare: 0.0005, writeShare: 1, mediaShare: 0 }],
      cdn: "cloudfront", lb: "elb", watch: ["eks", { instances: 80, zones: 3 }], cache: ["elasticache", { instances: 3, zones: 3 }], meta: ["dynamodb", { shards: 20 }], search: ["opensearch", { shards: 10, replicas: 2 }],
      upload: ["ecs", { instances: 2, zones: 2 }], jobs: "sqs", encode: ["mediaconvert", { instances: 6 }], files: "s3",
    }, "viewers > cdn > files; cdn > lb > watch > cache; watch > meta; watch > search; uploaders > upload > jobs > encode > files"),
    traffic: { usersRps: 100_000, botRps: 0 },
    tour: [
      { part: "upload", title: "The upload path", text: "The original file is stored, a job is queued, and the creator can close the tab." },
      { part: "encode", title: "One video becomes many", text: "Each video is encoded in several sizes and formats. Splitting it into pieces lets many workers share one long video." },
      { part: "files", title: "Where both paths meet", text: "Finished versions are written once and read a million times." },
      { part: "cdn", title: "The watching path", text: "Popular videos stay at the edge. The player asks for a few seconds at a time and changes quality with your connection." },
      { part: "meta", title: "Titles, channels, view counts", text: "This is small data with enormous traffic. A viral video is a classic hot key, so view counts are collected and added in batches." },
    ],
    experiments: [
      { label: "3× viewers", watch: "The upload path is not affected. The two are separated.", events: [spike(3)] },
      { label: "Break the encoders", watch: "Watching continues. New videos wait in the queue until you repair them.", events: [fail("encode", 6)] },
      { label: "Lose the cache", watch: "Can the metadata store and search carry every read?", events: [fail("cache", 3)] },
    ],
  },
  {
    id: "flash-sale", name: "Flash sale shop", group: "Products",
    summary: "1,000 phones, a million buyers, 12:00 sharp.",
    goodFor: "Studying a hot key, fairness, and never selling the same thing twice.",
    painful: "Everyone wants the same row in the database at the same second.",
    design: build({
      buyers: ["users", { writeShare: 0.2, mediaShare: 0.4 }], waf: ["waf", { strictness: 0.7 }], cdn: "cloudfront", files: "s3", gateway: "api-gateway", shop: ["ecs", { instances: 60, zones: 3 }],
      cache: ["elasticache", { instances: 3, zones: 3, hitRate: 0.95 }], orders: "sqs", checkout: ["workers", { instances: 60, zones: 3 }], db: ["aurora", { replicas: 2, size: 4 }],
    }, "buyers > waf > cdn > files; cdn > gateway > shop > cache; shop > db; shop > orders > checkout > db"),
    traffic: { usersRps: 15_000, botRps: 5000 },
    tour: [
      { part: "waf", title: "Keep out the resellers' bots", text: "Automated buyers arrive in the first millisecond. Limits per account keep the sale fair." },
      { part: "cache", title: "Stock count in memory", text: "'Decrease by one if above zero' is a single atomic step in Redis. It turns away most buyers without touching the database." },
      { part: "orders", title: "A line, like a real shop", text: "Winners get a place in the queue. The page says 'we are confirming your order'." },
      { part: "checkout", title: "The database sets the pace", text: "Workers take orders at a speed the database can handle, however large the crowd." },
    ],
    experiments: [
      { label: "12:00 sharp: 4×", watch: "The queue absorbs the orders. How long until it is empty again?", events: [spike(4, 20)] },
      { label: "Reseller bots", watch: "Compare the bots that arrive with those that reach the shop.", events: [{ type: "bots", botRps: 100_000 }] },
    ],
  },
  {
    id: "chat", name: "Chat app", group: "Products",
    summary: "Messages arrive in order, within moments, and are never lost.",
    goodFor: "Studying write-heavy systems, ordering, and long-lived connections.",
    painful: "Large groups: one message to 100,000 members is 100,000 deliveries.",
    design: build({
      users: ["users", { writeShare: 0.5, mediaShare: 0.1 }], lb: "elb", connect: ["ec2", { instances: 60, zones: 3 }], presence: ["elasticache", { instances: 3, zones: 3 }], files: "s3",
      log: ["msk", { partitions: 180 }], store: ["workers", { instances: 180, zones: 3 }], push: ["lambda", { latency: 80, capacity: 50 }], messages: ["keyspaces", { shards: 24 }],
    }, "users > lb > connect > presence; connect > messages; connect > files:media; connect > log > store > messages; log > push"),
    traffic: { usersRps: 15_000, botRps: 0 },
    tour: [
      { part: "connect", title: "Connections that stay open", text: "Phones keep a WebSocket open, so messages can be pushed to them. These servers do remember who is connected, which makes them harder to replace." },
      { part: "presence", title: "Who is online, and where?", text: "To deliver a message you must know which server holds the receiver's connection. That lookup lives in memory." },
      { part: "log", title: "Order inside a conversation", text: "The conversation id is the key, so its messages land in one partition and stay in order." },
      { part: "messages", title: "Storage made for writing", text: "Messages are stored by conversation and sorted by time. 'Show the last 50' is one quick read." },
      { part: "push", title: "Wake sleeping phones", text: "A second reader of the same log sends notifications to people who are offline." },
    ],
    experiments: [
      { label: "New Year, 00:00: 3×", watch: "Connection servers fill up first. The stream protects the message store.", events: [spike(3)] },
      { label: "Lose a zone", watch: "A third of all phones reconnect at the same time, which is a spike of its own.", events: [zoneLost, spike(1.3)] },
    ],
  },
  {
    id: "ride-hailing", name: "Ride hailing", group: "Products",
    summary: "Drivers send their position every few seconds, and riders want the nearest one now.",
    goodFor: "Studying constant writes, location data and matching.",
    painful: "Positions are worthless after ten seconds, but there are millions of them.",
    design: build({
      drivers: ["users", { trafficShare: 0.7, writeShare: 1, mediaShare: 0 }], riders: ["users", { trafficShare: 0.3, writeShare: 0.1, mediaShare: 0.1 }], gateway: "api-gateway", lb: "elb",
      location: ["ecs", { instances: 50, zones: 3 }], trips: ["ecs", { instances: 25, zones: 3, breaker: true, retries: 1 }], stream: ["kinesis", { partitions: 200 }], tracker: ["workers", { instances: 200, zones: 3 }],
      nearby: ["elasticache", { instances: 3, zones: 3, hitRate: 0.95 }], positions: ["dynamodb", { shards: 20 }], tripsDb: ["aurora", { replicas: 2 }],
    }, "drivers > lb > location > stream > tracker > positions; riders > gateway > trips > nearby; trips > tripsDb"),
    traffic: { usersRps: 15_000, botRps: 0 },
    tour: [
      { part: "drivers", title: "A steady rain of positions", text: "Each driver's phone reports its place every few seconds, all day, whether or not anyone wants a ride." },
      { part: "stream", title: "Positions as a stream", text: "Losing one position is fine, because another follows soon. Falling behind is not fine." },
      { part: "nearby", title: "The map is cut into cells", text: "Finding a driver means looking in the rider's map cell and its neighbours, in memory, instead of measuring the distance to everyone." },
      { part: "trips", title: "The trip itself is careful", text: "Two riders must never get the same driver. This part uses transactions, and here being right beats being fast." },
    ],
    experiments: [
      { label: "It starts to rain: 3×", watch: "Riders and drivers have separate paths. Which one fills first?", events: [spike(3)] },
      { label: "Break the trackers", watch: "Positions pile up and become old. For this data, skipping ahead beats catching up.", events: [fail("tracker", 200)] },
    ],
  },
];

export const findArchitecture = (id: string) => ARCHITECTURES.find((architecture) => architecture.id === id);

/** The live example on the home page: small, and one push from failing. */
export const HOME_DESIGN = build({ users: ["users", { writeShare: 0.1, mediaShare: 0.3 }], app: "ec2", db: "rds" }, "users > app > db");
