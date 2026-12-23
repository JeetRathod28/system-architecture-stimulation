import { build } from "@/design/build";
import type { Design, Traffic } from "@/engine/types";
import type { ScheduledEvent } from "@/store/simulator";

interface Side {
  caption: string;
  design: Design;
}

export type Demo =
  | { type: "simulation"; traffic: Traffic; schedule?: ScheduledEvent[]; without: Side; with: Side; notice: string }
  | { type: "story"; without: string[]; with: string[]; notice: string };

const reads = { writeShare: 0, mediaShare: 0 };
const mixed = { writeShare: 0.1, mediaShare: 0 };
const writes = { writeShare: 1, mediaShare: 0 };
const media = { writeShare: 0, mediaShare: 0.8 };
const people = (usersRps: number, botRps = 0): Traffic => ({ usersRps, botRps });
const users = (mix: object): [string, object] => ["users", mix];

const containers = (service: string): Demo => ({
  type: "simulation", traffic: people(1000),
  without: { caption: "One container, started by hand", design: build({ u: users(mixed), app: service, db: "rds" }, "u > app > db") },
  with: { caption: "Four copies kept running for you", design: build({ u: users(mixed), lb: "elb", app: [service, { instances: 4 }], db: "rds" }, "u > lb > app > db") },
  notice: "The same container image runs four times. If one copy stops, another is started in its place.",
});

export const DEMOS: Record<string, Demo> = {
  "route-53": {
    type: "simulation", traffic: people(600), schedule: [{ at: 8, event: { type: "region", down: true } }],
    without: { caption: "One region", design: build({ u: users(reads), lb: "elb", app: ["ec2", { instances: 3 }] }, "u > lb > app") },
    with: { caption: "Route 53 with a second region", design: build({ u: users(reads), dns: "route-53", a: ["ec2", { instances: 2 }], b: ["ec2", { instances: 2, region: 2 }] }, "u > dns > a; dns > b") },
    notice: "Region A goes dark after 8 seconds. Route 53 notices the failed health check and sends everyone to region B.",
  },
  "global-accelerator": {
    type: "simulation", traffic: people(600), schedule: [{ at: 8, event: { type: "region", down: true } }],
    without: { caption: "Users travel to one region", design: build({ u: ["users", { ...reads, latency: 120 }], app: ["ec2", { size: 2 }] }, "u > app") },
    with: { caption: "They join the fast network nearby", design: build({ u: ["users", { ...reads, latency: 40 }], ga: "global-accelerator", a: ["ec2", { size: 2 }], b: ["ec2", { size: 2, region: 2 }] }, "u > ga > a; ga > b") },
    notice: "Compare the response times, then watch region A go dark after 8 seconds.",
  },
  cloudfront: {
    type: "simulation", traffic: people(800),
    without: { caption: "Your server sends every image", design: build({ u: users(media), app: ["ec2", { size: 2 }] }, "u > app") },
    with: { caption: "CloudFront sends the copies", design: build({ u: users(media), cdn: "cloudfront", app: ["ec2", { size: 2 }] }, "u > cdn > app") },
    notice: "95% of the images never reach your server, so it has time for the rest.",
  },
  "api-gateway": {
    type: "simulation", traffic: people(700), schedule: [{ at: 8, event: { type: "failKind", kind: "service" } }],
    without: { caption: "Phones call each service directly", design: build({ u: users(reads), a: ["ecs", { instances: 2 }], b: ["ecs", { instances: 2 }] }, "u > a; u > b") },
    with: { caption: "One front door", design: build({ u: users(reads), gw: "api-gateway", a: ["ecs", { instances: 3 }], b: ["ecs", { instances: 3 }] }, "u > gw > a; gw > b") },
    notice: "One copy of the first service dies after 8 seconds. The gateway finds the healthy copies, while phones with a fixed address cannot.",
  },
  elb: {
    type: "simulation", traffic: people(900),
    without: { caption: "Three servers, one known address", design: build({ u: users(reads), app: ["ec2", { instances: 3 }] }, "u > app") },
    with: { caption: "A load balancer in front", design: build({ u: users(reads), lb: "elb", app: ["ec2", { instances: 3 }] }, "u > lb > app") },
    notice: "Both sides pay for three servers. Only one side uses them.",
  },
  waf: {
    type: "simulation", traffic: people(300, 1500),
    without: { caption: "Bots reach your server", design: build({ u: users(reads), app: ["ec2", { size: 2 }] }, "u > app") },
    with: { caption: "WAF blocks most of them", design: build({ u: users(reads), waf: ["waf", { strictness: 0.7 }], app: ["ec2", { size: 2 }] }, "u > waf > app") },
    notice: "300 people and 1,500 bots per second arrive. With WAF, the server spends its time on people.",
  },
  shield: {
    type: "simulation", traffic: people(300, 3000),
    without: { caption: "The flood hits you", design: build({ u: users(reads), app: ["ec2", { size: 4 }] }, "u > app") },
    with: { caption: "Shield absorbs much of it", design: build({ u: users(reads), sh: ["shield", { strictness: 1 }], app: ["ec2", { size: 4 }] }, "u > sh > app") },
    notice: "Shield takes the bulk of the flood. In real systems WAF sits behind it and handles the cleverer requests that remain.",
  },
  ec2: {
    type: "simulation", traffic: people(900),
    without: { caption: "One small server", design: build({ u: users(mixed), app: "ec2", db: "rds" }, "u > app > db") },
    with: { caption: "A size that fits the work", design: build({ u: users(mixed), app: ["ec2", { size: 4 }], db: "rds" }, "u > app > db") },
    notice: "You can swap the size in minutes. It is still one machine, though, so it can still fail.",
  },
  "auto-scaling": {
    type: "simulation", traffic: people(400), schedule: [{ at: 5, event: { type: "traffic", usersRps: 2400 } }],
    without: { caption: "Always two servers", design: build({ u: users(reads), lb: "elb", app: ["ec2", { instances: 2 }] }, "u > lb > app") },
    with: { caption: "Two to twenty servers", design: build({ u: users(reads), lb: "elb", app: ["ec2", { instances: 2, minInstances: 2, autoScale: true, bootSeconds: 15 }] }, "u > lb > app") },
    notice: "Traffic rises after 5 seconds. Watch the pause before new servers are ready. It is shortened to 15 seconds here.",
  },
  lambda: {
    type: "simulation", traffic: people(300), schedule: [{ at: 5, event: { type: "spike", multiplier: 10, seconds: 60 } }],
    without: { caption: "Two servers that may be full", design: build({ u: users(reads), lb: "elb", app: ["ec2", { instances: 2 }] }, "u > lb > app") },
    with: { caption: "As many copies as needed", design: build({ u: users(reads), gw: "api-gateway", fn: "lambda" }, "u > gw > fn") },
    notice: "A 10× spike begins after 5 seconds. Lambda starts more copies. The first requests are slower, which is called a cold start.",
  },
  ecs: containers("ecs"),
  eks: containers("eks"),
  fargate: containers("fargate"),
  s3: {
    type: "simulation", traffic: people(600),
    without: { caption: "Files on the server's own disk", design: build({ u: users(media), app: ["ec2", { size: 2 }] }, "u > app") },
    with: { caption: "Files in S3, behind a CDN", design: build({ u: users(media), cdn: "cloudfront", files: "s3", app: ["ec2", { size: 2 }] }, "u > cdn > files; cdn > app") },
    notice: "Files take a different road, so the server only handles real requests. Losing the server no longer loses the files.",
  },
  rds: {
    type: "simulation", traffic: people(400), schedule: [{ at: 8, event: { type: "failKind", kind: "database" } }],
    without: { caption: "A database you installed yourself", design: build({ u: users(mixed), app: ["ec2", { size: 2 }], db: "rds" }, "u > app > db") },
    with: { caption: "RDS with a standby in another zone", design: build({ u: users(mixed), app: ["ec2", { size: 2 }], db: ["rds", { zones: 2 }] }, "u > app > db") },
    notice: "The primary fails after 8 seconds. With a standby, RDS switches over, and service returns after about 20 seconds.",
  },
  aurora: {
    type: "simulation", traffic: people(9000),
    without: { caption: "One database takes every read", design: build({ u: users(reads), app: ["lambda", { capacity: 100 }], db: ["aurora", { replicas: 0 }] }, "u > app > db") },
    with: { caption: "Two replicas on shared storage", design: build({ u: users(reads), app: ["lambda", { capacity: 100 }], db: ["aurora", { replicas: 2 }] }, "u > app > db") },
    notice: "Replicas read from the same storage, so adding one does not mean copying the whole database first.",
  },
  dynamodb: {
    type: "simulation", traffic: people(5000),
    without: { caption: "One SQL primary takes every write", design: build({ u: users(writes), app: ["lambda", { capacity: 100 }], db: "rds" }, "u > app > db") },
    with: { caption: "DynamoDB spreads items by key", design: build({ u: users(writes), app: ["lambda", { capacity: 100 }], db: "dynamodb" }, "u > app > db") },
    notice: "Ten partitions each take a tenth of the writes. Select DynamoDB in the sandbox and raise 'Hot key' to see how a bad key ruins this.",
  },
  documentdb: {
    type: "story",
    without: ["A shop sells phones, shoes and books", "Every product type needs different columns", "The table gets 200 columns, mostly empty", "Each new product type needs a schema change"],
    with: ["Each product is one JSON document", "A phone has 'battery', a book has 'pages'", "Search by any field you index", "A new product type needs no change"],
    notice: "Flexible shape is freedom for the writer. The reader's code must then cope with missing fields.",
  },
  keyspaces: {
    type: "simulation", traffic: people(6000),
    without: { caption: "Chat messages into one primary", design: build({ u: users(writes), app: ["lambda", { capacity: 100 }], db: "rds" }, "u > app > db") },
    with: { caption: "Spread over many machines", design: build({ u: users(writes), app: ["lambda", { capacity: 100 }], db: "keyspaces" }, "u > app > db") },
    notice: "Each conversation id lives on one machine, and different conversations live on different machines.",
  },
  elasticache: {
    type: "simulation", traffic: people(5000),
    without: { caption: "Every read goes to the database", design: build({ u: users(reads), app: ["lambda", { capacity: 100 }], db: "rds" }, "u > app > db") },
    with: { caption: "Popular answers come from memory", design: build({ u: users(reads), app: ["lambda", { capacity: 100 }], cache: "elasticache", db: "rds" }, "u > app > cache; app > db") },
    notice: "85% of reads are answered in about a millisecond, and the database gets only the rest.",
  },
  opensearch: {
    type: "story",
    without: ["A user types 'iphnoe case'", "SQL looks for that exact text in every row", "Ten million rows are read", "Nothing is found, slowly"],
    with: ["The same words go to OpenSearch", "The word index is checked, close spellings too", "Only matching products are read", "The best matches come first, quickly"],
    notice: "Keep the real data in your main database, and copy it into the search index.",
  },
  redshift: {
    type: "story",
    without: ["The boss asks for three years of sales by city", "The live shop database reads 400 million rows", "Checkout slows to a crawl", "Customers leave"],
    with: ["Sales are copied to Redshift every hour", "The report reads only 'city' and 'amount'", "Many machines share the work", "Checkout never notices"],
    notice: "Two kinds of work: many tiny transactions (OLTP) and a few huge questions (OLAP). They want different databases.",
  },
  athena: {
    type: "story",
    without: ["You need one answer from last month's logs", "Set up a database cluster", "Load 2 TB into it", "Ask one question, then pay for an idle cluster"],
    with: ["The logs are already in S3", "Describe their format once", "Run one SQL query", "Pay for the data it read, and nothing after"],
    notice: "Store logs in column files, in folders by date. Then a question about Tuesday reads only Tuesday.",
  },
  glue: {
    type: "story",
    without: ["Sales are in CSV, users in SQL, clicks in JSON", "An analyst merges them by hand every Monday", "Dates have three different formats", "The report is late and slightly wrong"],
    with: ["A nightly job reads all three", "It fixes dates and removes duplicates", "It writes clean files to S3", "Monday's report is ready on Monday"],
    notice: "This is called ETL: extract, transform, load.",
  },
  sqs: {
    type: "simulation", traffic: people(150), schedule: [{ at: 5, event: { type: "spike", multiplier: 5, seconds: 10 } }],
    without: { caption: "Users wait for the slow job", design: build({ u: users(writes), app: "ec2", w: ["workers", { instances: 3 }] }, "u > app > w") },
    with: { caption: "The job waits in a queue", design: build({ u: users(writes), app: ["ec2", { size: 2 }], q: "sqs", w: ["workers", { instances: 3 }] }, "u > app > q > w") },
    notice: "A 5× burst starts after 5 seconds. Without the queue it becomes errors. With it, a line forms and then shrinks.",
  },
  sns: {
    type: "story",
    without: ["An order is placed", "The order service calls email, then stock, then loyalty", "Loyalty is down, so the order fails", "Adding 'fraud check' means changing the order service"],
    with: ["An order is placed", "One message goes to the 'order placed' topic", "Email, stock and loyalty each get a copy", "'Fraud check' simply subscribes"],
    notice: "The sender does not know who listens. That is what loosely coupled means.",
  },
  eventbridge: {
    type: "story",
    without: ["Fifteen services send events to each other", "Each knows the address of the others", "Nobody can say who depends on whom", "Every change breaks something"],
    with: ["All events go to one bus", "A rule: 'orders over $1,000 go to fraud check'", "Another: 'every night at 2:00, run the report'", "Adding a listener is a new rule, not new code"],
    notice: "SNS sends to everyone who subscribed. EventBridge looks inside each event to decide.",
  },
  msk: {
    type: "simulation", traffic: people(800),
    without: { caption: "Two partitions, eight consumers", design: build({ u: users(writes), k: ["msk", { partitions: 2 }], w: ["workers", { instances: 8 }] }, "u > k > w") },
    with: { caption: "Eight partitions, eight consumers", design: build({ u: users(writes), k: ["msk", { partitions: 8 }], w: ["workers", { instances: 8 }] }, "u > k > w") },
    notice: "Both have eight consumers. With two partitions, six of them have nothing to read, and unread events (lag) pile up.",
  },
  kinesis: {
    type: "simulation", traffic: people(3000),
    without: { caption: "Two shards", design: build({ u: users(writes), k: ["kinesis", { partitions: 2 }], w: ["workers", { instances: 40, capacity: 200 }] }, "u > k > w") },
    with: { caption: "Forty shards", design: build({ u: users(writes), k: ["kinesis", { partitions: 40 }], w: ["workers", { instances: 40, capacity: 200 }] }, "u > k > w") },
    notice: "Each shard accepts a limited number of records per second. Too few shards means refused events.",
  },
  mediaconvert: {
    type: "simulation", traffic: people(40), schedule: [{ at: 5, event: { type: "spike", multiplier: 5, seconds: 10 } }],
    without: { caption: "The uploader waits for encoding", design: build({ u: users(writes), app: "ec2", mc: "mediaconvert" }, "u > app > mc") },
    with: { caption: "Encoding jobs wait in a queue", design: build({ u: users(writes), app: "ec2", q: "sqs", mc: "mediaconvert" }, "u > app > q > mc") },
    notice: "The upload is confirmed at once, and the video appears when its versions are ready.",
  },
  mediapackage: {
    type: "simulation", traffic: people(20_000),
    without: { caption: "Your servers send the video", design: build({ u: users({ writeShare: 0, mediaShare: 0.95 }), lb: "elb", app: ["ec2", { instances: 10 }] }, "u > lb > app") },
    with: { caption: "Packaged once, spread by the CDN", design: build({ u: users({ writeShare: 0, mediaShare: 0.95 }), cdn: "cloudfront", pkg: "mediapackage", app: ["ec2", { instances: 10 }] }, "u > cdn > pkg; cdn > app") },
    notice: "MediaPackage serves each segment to the CDN, and the CDN serves it to everyone.",
  },
  cognito: {
    type: "story",
    without: ["You store passwords in your own table", "You write reset emails, codes and lockouts", "One mistake leaks every password", "Adding Google login takes weeks"],
    with: ["The user signs in with Cognito", "Your app receives a signed token", "Each API call checks the signature", "Google login is a setting"],
    notice: "Authentication asks 'who are you?'. Authorisation asks 'may you do this?'. Cognito mainly answers the first.",
  },
  iam: {
    type: "story",
    without: ["The image resizer has full access", "A bug lets an attacker run code in it", "They read the customer database", "They delete the backups as well"],
    with: ["The resizer may read one folder and write another", "The same bug is attacked", "Reading the database: denied", "Deleting backups: denied, and logged"],
    notice: "This is least privilege: give only what the job needs, so one break-in stays small.",
  },
  kms: {
    type: "story",
    without: ["Customer files are encrypted", "The key sits in a file on the same server", "The server is stolen", "The thief has both the lock and the key"],
    with: ["The key never leaves KMS", "The server asks KMS to unlock each data key", "The server is stolen, and its role is switched off", "The files stay unreadable, and every request was logged"],
    notice: "Encryption moves the problem from protecting data to protecting keys. KMS exists for that second problem.",
  },
  "secrets-manager": {
    type: "story",
    without: ["The database password is in the code", "The code is copied to 30 laptops", "One copy becomes public", "Changing the password breaks five apps"],
    with: ["The code contains only the secret's name", "The app asks for the value when it starts", "The password changes every 30 days by itself", "A leaked old password no longer works"],
    notice: "If a secret was ever committed to Git, change it. Deleting the line does not remove it from history.",
  },
  "step-functions": {
    type: "story",
    without: ["Card is charged", "Stock is reserved", "The shipping service crashes", "The customer has paid and nothing happens"],
    with: ["Card is charged: recorded", "Stock is reserved: recorded", "Shipping fails after three tries", "The undo path runs: release stock, refund card"],
    notice: "Undo steps across several services are called a saga.",
  },
  medialive: {
    type: "story",
    without: ["The stadium sends one 4K feed", "Phones on weak signal cannot play it", "Video stops and buffers", "Fans go elsewhere"],
    with: ["The feed enters MediaLive", "It makes 1080p, 720p, 480p and 240p at once", "Each player picks what its connection can handle", "On the train, quality drops but play continues"],
    notice: "Players switching quality by themselves is called adaptive bitrate streaming.",
  },
  personalize: {
    type: "story",
    without: ["Everyone sees the same ten shows", "A cricket fan is shown cookery", "They scroll, then give up", "They cancel next month"],
    with: ["What each person watches is recorded", "A model learns which people are alike", "The cricket fan sees tonight's match first", "New shows find their audience"],
    notice: "A new user has no history, which is called the cold-start problem. Show what is popular until you know more.",
  },
  cloudwatch: {
    type: "story",
    without: ["The disk slowly fills up", "At 03:00 the database stops", "At 08:00 a customer complains", "You search for the cause for two hours"],
    with: ["Disk use is measured every minute", "At 80% an alarm is sent", "You add space during the afternoon", "Nobody outside ever knows"],
    notice: "Begin with four signals: traffic, errors, response time, and how full things are.",
  },
  "x-ray": {
    type: "story",
    without: ["Checkout takes 4 seconds", "It passes through eight services", "Each team says 'ours is fast'", "The meeting lasts all afternoon"],
    with: ["One checkout is traced", "Cart 20 ms, tax 30 ms, stock 3,700 ms", "Stock calls the database 90 times in a loop", "One query replaces 90, and checkout is fast"],
    notice: "Metrics say that something is slow. Traces say where.",
  },
};
