import { chooseServer, type Balancing } from "@/components/demos/concept-logic";

export const SERVERS = ["A", "B", "C"] as const;
export const TURNS = 30;
/** Work one server can have waiting. A request that does not fit is lost. */
export const ROOM = 8;
const HEAVY_CHANCE = 0.42;
const OUTAGE_TURNS = 6;

export interface Round {
  sizes: number[];
  /** One server is down from turn `from` until turn `to`. */
  outage: { server: number; from: number; to: number };
}

export interface LineState {
  turn: number;
  queues: number[];
  served: number;
  lost: number;
}

export const emptyLines = (): LineState => ({ turn: 0, queues: SERVERS.map(() => 0), served: 0, lost: 0 });

export function makeRound(random: () => number): Round {
  const sizes = Array.from({ length: TURNS }, () => (random() < HEAVY_CHANCE ? 5 + Math.floor(random() * 3) : 1 + Math.floor(random() * 2)));
  const from = 11 + Math.floor(random() * 6);
  return { sizes, outage: { server: Math.floor(random() * SERVERS.length), from, to: from + OUTAGE_TURNS } };
}

export const isDown = ({ outage }: Round, server: number, turn: number) => server === outage.server && turn >= outage.from && turn < outage.to;

/** One turn: the request joins a line, then every running server finishes one unit of work. Null means nobody chose in time. */
export function send(round: Round, state: LineState, server: number | null): LineState {
  const { turn, queues } = state;
  const size = round.sizes[turn];
  const fits = server !== null && !isDown(round, server, turn) && queues[server] + size <= ROOM;
  return {
    turn: turn + 1,
    queues: queues.map((queue, i) => {
      const next = queue + (fits && i === server ? size : 0);
      return isDown(round, i, turn) ? next : Math.max(0, next - 1);
    }),
    served: state.served + (fits ? 1 : 0),
    lost: state.lost + (fits ? 0 : 1),
  };
}

/** Every state from the empty start to the end of the round. */
export function playAll(round: Round, choose: (state: LineState) => number | null): LineState[] {
  const states = [emptyLines()];
  while (states.length <= round.sizes.length) states.push(send(round, states[states.length - 1], choose(states[states.length - 1])));
  return states;
}

/** An automatic balancer. Health checks tell it which servers are up, as they would in real life. */
export function autopilot(round: Round, method: Exclude<Balancing, "ip-hash">): LineState[] {
  return playAll(round, ({ turn, queues }) => {
    const healthy = queues.map((_, i) => i).filter((i) => !isDown(round, i, turn));
    return healthy[chooseServer(method, healthy.map((i) => queues[i]), turn, 0)];
  });
}

/** The time to decide shrinks from relaxed to brisk. */
export const decisionMs = (turn: number) => Math.round(2600 - (1300 * turn) / TURNS);

export function balancerStars(you: number, leastBusy: number, turns: number): number {
  if (you >= leastBusy) return 3;
  if (you >= turns) return 2;
  return you >= TURNS * 0.6 ? 1 : 0;
}
