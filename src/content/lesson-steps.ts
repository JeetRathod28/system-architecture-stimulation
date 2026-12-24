import type { Lesson } from "./lesson-types";

type Guide = Pick<Lesson, "culprit" | "steps">;

export const GUIDES: Record<string, Guide> = {
  "one-server": {
    culprit: { part: "app", because: "The server gets 800 requests per second and can do about 500. The database could take much more." },
    steps: [
      { title: "Give the server more power", todo: "Click {ec2}. In its settings, change 'Server size' from 1× to 2×.", notice: "The load halves, because the same work is now spread over twice the power.", edits: [{ type: "config", partId: "app", patch: { size: 2 } }] },
    ],
  },
  "bigger-or-more": {
    culprit: { part: "app", because: "6,000 requests arrive. Even the biggest size handles only about 4,000, so size alone cannot save you." },
    steps: [
      { title: "Give users one shared address", todo: "Add one {elb}. Connect Users to it, and connect it to {ec2}. Then click the old line from Users to {ec2} and remove it.", notice: "Nothing gets faster yet. The balancer has only one server to send people to.", edits: [{ type: "insertBefore", partId: "app", service: "elb" }] },
      { title: "Now add servers", todo: "Click {ec2} and raise 'Servers' to 16.", notice: "Count them on the board. Each takes one sixteenth of the visitors.", edits: [{ type: "config", partId: "app", patch: { instances: 16 } }] },
    ],
  },
  "load-balancing": {
    culprit: { part: "app", because: "Look at the three servers: one is working and two are idle. Users only know the first one's address." },
    steps: [
      { title: "Put a load balancer in front", todo: "Add one {elb}. Connect Users to it, and connect it to {ec2}. Then click the old line from Users to {ec2} and remove it.", notice: "The idle servers wake up, and each takes a third.", edits: [{ type: "insertBefore", partId: "app", service: "elb" }] },
      { title: "Keep a spare", todo: "Click {ec2} and raise 'Servers' to 4.", notice: "When one crashes, three are left. Three can carry the full load without strain.", edits: [{ type: "config", partId: "app", patch: { instances: 4 } }] },
    ],
  },
  caching: {
    culprit: { part: "db", because: "The servers are fine. The database is asked the same questions 8,000 times per second and can answer 2,000." },
    steps: [
      { title: "Remember popular answers", todo: "Add {elasticache} and connect {ec2} to it. Keep the line from {ec2} to {rds} as well.", notice: "85% of the reads stop at the cache. The database turns calm.", edits: [{ type: "attach", callers: ["app"], service: "elasticache" }] },
      { title: "Prepare for the cache failing", todo: "Click {elasticache} and raise 'Nodes' to 2.", notice: "At 0:40 one node dies and the other still has the answers. With one node, 8,000 reads would hit the database at once.", edits: [{ type: "config", partId: "elasticache-1", patch: { instances: 2 } }] },
    ],
  },
  cdn: {
    culprit: { part: "app", because: "The servers spend nearly all their time sending images. Each image costs four times a normal request." },
    steps: [
      { title: "Serve copies near the users", todo: "Add {cloudfront}. Connect Users to it, and connect it to the {elb}. Then click the old line from Users to the {elb} and remove it.", notice: "The triangles (images) stop at {cloudfront}. Only misses continue.", edits: [{ type: "insertAfter", partId: "users", service: "cloudfront" }] },
      { title: "Keep the originals out of your servers", todo: "Add {s3}, then connect {cloudfront} to it.", notice: "Even the misses skip your servers now. This pair, a CDN and file storage, appears in almost every large design.", edits: [{ type: "add", id: "s3-1", service: "s3" }, { type: "link", source: "cloudfront-1", target: "s3-1" }] },
    ],
  },
  "read-replicas": {
    culprit: { part: "db", because: "The cache misses 70% of the time, so more than 6,000 reads per second still reach a database that can do 2,000." },
    steps: [
      { title: "Add two copies", todo: "Click {rds} and raise 'Read replicas' to 2.", notice: "Better, but still full: three copies share more than 6,000 reads.", edits: [{ type: "config", partId: "db", patch: { replicas: 2 } }] },
      { title: "Add enough copies", todo: "Raise 'Read replicas' to 5.", notice: "Six copies share the reading, about 1,000 each. That is half of what each can do.", edits: [{ type: "config", partId: "db", patch: { replicas: 5 } }] },
    ],
  },
  sharding: {
    culprit: { part: "db", because: "There are 12 shards, but one of them receives more than 70% of all writes." },
    steps: [
      { title: "Choose a better key", todo: "Click {rds} and move 'Hot key' down to 0%. This stands for sharding by player id instead of by country.", notice: "The load falls sharply without buying anything. Every shard now gets an equal part.", edits: [{ type: "config", partId: "db", patch: { hotKey: 0 } }] },
      { title: "Leave some room", todo: "Raise 'Shards' to 20.", notice: "12 shards were exactly full. With 20, each is about 60% busy.", edits: [{ type: "config", partId: "db", patch: { shards: 20 } }] },
    ],
  },
  "auto-scaling": {
    culprit: { part: "app", because: "Two servers meet ten times the traffic. Auto scaling orders more, but they need 60 seconds to start." },
    steps: [
      { title: "Start servers before the advert", todo: "Click {ec2}. Under 'Auto scaling', raise 'At least' to 10.", notice: "Ten servers are already running at 0:40, so nobody notices the jump.", edits: [{ type: "config", partId: "app", patch: { minInstances: 10 } }] },
    ],
  },
  bots: {
    culprit: { part: "app", because: "The servers are full, but look at what fills them: the crosses are bots, and there are far more of them than people." },
    steps: [
      { title: "Check requests at the door", todo: "Add {waf}. Connect Users to it, and connect it to the {elb}. Then click the old line from Users to the {elb} and remove it. If you keep that line, half the bots walk around {waf}.", notice: "Most crosses stop at {waf}. Everything behind it gets quieter.", edits: [{ type: "insertAfter", partId: "users", service: "waf" }] },
      { title: "Tune the rules", todo: "Click {waf} and raise 'Bot rules' to 70%.", notice: "More bots are stopped, and still no real customer. Try 100% afterwards and watch real people being refused.", edits: [{ type: "config", partId: "waf-1", patch: { strictness: 0.7 } }] },
    ],
  },
  queues: {
    culprit: { part: "jobs", because: "The workers can make 400 invoices per second. The sale brings 1,000, and every customer waits for theirs." },
    steps: [
      { title: "Let the work wait in line", todo: "Add {sqs}. Connect {ec2} to it, and connect it to {workers}. Then click the old line from {ec2} to {workers} and remove it.", notice: "Customers get a reply at once. The number waiting rises during the sale, then falls to zero.", edits: [{ type: "insertBefore", partId: "jobs", service: "sqs" }] },
    ],
  },
  kafka: {
    culprit: { part: "log", because: "Kafka has 2 partitions, so only 2 of your 10 consumers may read. The rest have nothing to do." },
    steps: [
      { title: "Open more lanes", todo: "Click {msk} and raise 'Partitions' to 30.", notice: "All ten consumers are busy now, but ten can handle only 1,000 of the 2,000 events.", edits: [{ type: "config", partId: "log", patch: { partitions: 30 } }] },
      { title: "Add consumers to use them", todo: "Click {workers} and raise 'Servers' to 30.", notice: "Lag drops to zero. One consumer per partition, with some room to spare.", edits: [{ type: "config", partId: "readers", patch: { instances: 30 } }] },
    ],
  },
  microservices: {
    culprit: { part: "accounts", because: "There was only one copy of this service, and phones have no way to find another." },
    steps: [
      {
        title: "Build one front door", todo: "Add {api-gateway}. Connect Users to it, and connect it to all three services. Then remove the three old lines from Users.",
        notice: "Phones know only the gateway now. You can move services behind it freely.",
        edits: [
          { type: "add", id: "api-gateway-1", service: "api-gateway" }, { type: "link", source: "users", target: "api-gateway-1" },
          ...["accounts", "orders", "catalogue"].flatMap((id) => [{ type: "unlink" as const, source: "users", target: id }, { type: "link" as const, source: "api-gateway-1", target: id }]),
        ],
      },
      { title: "Run copies of each service", todo: "Click each {ecs} service and raise 'Servers' to 3.", notice: "When one copy of Accounts crashes, two others answer.", edits: ["accounts", "orders", "catalogue"].map((partId) => ({ type: "config" as const, partId, patch: { instances: 3 } })) },
    ],
  },
  "retry-storm": {
    culprit: { part: "db", because: "The spike ended at 0:25, but the database still gets more than twice its normal load. The extra calls are your own retries." },
    steps: [
      { title: "Install a circuit breaker", todo: "Click {ec2} and switch on 'Circuit breaker'.", notice: "When most calls fail, the servers stop calling for 10 seconds. The database empties its hands and recovers.", edits: [{ type: "config", partId: "app", patch: { breaker: true } }] },
    ],
  },
  "event-sourcing": {
    culprit: { part: "db", because: "One database does both jobs. Each write costs about three times a read, so the two together are far too much." },
    steps: [
      {
        title: "Give writing its own service", todo: "Add a second {ec2} with 5 servers and connect the {elb} to it. Click that line and set it to carry 'Writes'. Set the old line, from {elb} to {ec2}, to 'Reads'.",
        notice: "The squares (writes) and circles (reads) now take separate roads. This is the 'command' side and the 'query' side of CQRS.",
        edits: [{ type: "add", id: "ec2-1", service: "ec2", patch: { instances: 5 } }, { type: "link", source: "lb", target: "ec2-1", carries: "write" }, { type: "link", source: "lb", target: "app", carries: "read" }],
      },
      {
        title: "Record facts in a log", todo: "Add {msk} with 30 partitions, and connect the new {ec2} to it.",
        notice: "Every change is added to the end of the log and never edited. The log is now the truth.",
        edits: [{ type: "add", id: "msk-1", service: "msk", patch: { partitions: 30 } }, { type: "link", source: "ec2-1", target: "msk-1" }],
      },
      {
        title: "Build a view for reading", todo: "Add {workers} (28 servers) and {dynamodb}. Connect {msk} to {workers}, and {workers} to {dynamodb}.",
        notice: "The workers read each fact and update a table shaped for your screens. This worker is called a projector.",
        edits: [{ type: "add", id: "workers-1", service: "workers", patch: { instances: 28 } }, { type: "add", id: "dynamodb-1", service: "dynamodb" }, { type: "link", source: "msk-1", target: "workers-1" }, { type: "link", source: "workers-1", target: "dynamodb-1" }],
      },
      {
        title: "Read from the view", todo: "Connect the first {ec2} to {dynamodb}, then remove the old {rds}.",
        notice: "Reading and writing no longer meet. You could add a second view, such as search, without touching either side.",
        edits: [{ type: "link", source: "app", target: "dynamodb-1" }, { type: "remove", partId: "db" }],
      },
    ],
  },
  failure: {
    culprit: { part: "app", because: "Every server is in the same zone. When it loses power, all six go at once, and so does the database." },
    steps: [
      { title: "Use more than one zone", todo: "Click {ec2}: set 'Zones' to 2 and 'Servers' to 8. Click {aurora} and set 'Zones' to 3.", notice: "Losing a zone now kills half of the servers, and the other half carries on.", edits: [{ type: "config", partId: "app", patch: { zones: 2, instances: 8 } }, { type: "config", partId: "db", patch: { zones: 3 } }] },
      { title: "Let DNS choose a region", todo: "Add {route-53}. Connect Users to it, and connect it to the {elb}. Then click the old line from Users to the {elb} and remove it.", notice: "Nothing changes yet. {route-53} needs a second place to send people.", edits: [{ type: "insertBefore", partId: "lb", service: "route-53" }] },
      {
        title: "Build a copy in region B", todo: "Add a second {elb}, {ec2} (8 servers, 2 zones) and {aurora}. Set 'Region' to B on all three. Connect {route-53} to the new {elb}, then on to {ec2} and {aurora}.",
        notice: "When region A goes dark, {route-53} sends everyone to region B within seconds.",
        edits: [
          { type: "add", id: "elb-1", service: "elb", patch: { region: 2 } }, { type: "add", id: "ec2-1", service: "ec2", patch: { instances: 8, zones: 2, region: 2 } }, { type: "add", id: "aurora-1", service: "aurora", patch: { zones: 3, region: 2 } },
          { type: "link", source: "route-53-1", target: "elb-1" }, { type: "link", source: "elb-1", target: "ec2-1" }, { type: "link", source: "ec2-1", target: "aurora-1" },
        ],
      },
    ],
  },
  capstone: {
    culprit: { part: "app", because: "200,000 requests per second hit ten servers, and most of them ask for video. The first job is to keep that away." },
    steps: [
      { title: "Guard the door", todo: "Add {waf} and set 'Bot rules' to 70%. Connect Users to it, and connect it to the {elb}. Then click the old line from Users to the {elb} and remove it.", notice: "The bots at 1:10 will be stopped here, before they cost you anything.", edits: [{ type: "insertAfter", partId: "users", service: "waf", patch: { strictness: 0.7 } }] },
      { title: "Serve video from the edge", todo: "Add {cloudfront}. Connect {waf} to it, then connect it to the {elb} and to {s3}. Remove two old lines: {waf} to the {elb}, and {ec2} to {s3}.", notice: "90% of the traffic disappears from your servers. This is the biggest win of all.", edits: [{ type: "insertAfter", partId: "waf-1", service: "cloudfront" }, { type: "link", source: "cloudfront-1", target: "files" }, { type: "unlink", source: "app", target: "files" }] },
      { title: "Cache the reads", todo: "Add {elasticache} and connect {ec2} to it. Give it 3 nodes and 3 zones.", notice: "The database sees only 15% of the reads.", edits: [{ type: "attach", callers: ["app"], service: "elasticache", patch: { instances: 3, zones: 3 } }] },
      { title: "Choose a database that spreads writes", todo: "Add {dynamodb}, connect {ec2} to it, and remove {rds}.", notice: "Thousands of small writes are spread over many partitions by user id.", edits: [{ type: "add", id: "dynamodb-1", service: "dynamodb" }, { type: "link", source: "app", target: "dynamodb-1" }, { type: "remove", partId: "db" }] },
      { title: "Smooth the writes with a stream", todo: "Add {msk} with 90 partitions and {workers} with 90 servers in 3 zones. Connect {ec2} to {msk}, {msk} to {workers}, and {workers} to {dynamodb}.", notice: "Hearts and poll votes are accepted at once and counted a moment later.", edits: [{ type: "add", id: "msk-1", service: "msk", patch: { partitions: 90 } }, { type: "add", id: "workers-1", service: "workers", patch: { instances: 90, zones: 3 } }, { type: "link", source: "app", target: "msk-1" }, { type: "link", source: "msk-1", target: "workers-1" }, { type: "link", source: "workers-1", target: "dynamodb-1" }] },
      { title: "Start the servers before the match", todo: "Click {ec2}: set 'Zones' to 3 and 'Servers' to 120.", notice: "Two thirds of them are enough, so you survive the lost zone at 1:40.", edits: [{ type: "config", partId: "app", patch: { zones: 3, instances: 120 } }] },
    ],
  },
};
