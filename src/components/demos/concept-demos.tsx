"use client";

import { useState, type ReactNode } from "react";
import { Button, Choice, Stepper } from "@/components/ui/controls";
import type { ConceptId } from "@/content/concepts";
import {
  assignPartitions, chooseServer, moduloOwner, replay, requestKey, ringOwner, ringPosition,
  type AccountEvent, type Balancing, type CacheEntry, type Eviction,
} from "./concept-logic";

/** Told apart by letter as well as by colour. */
const COLOURS = ["#1f4fe0", "#08807a", "#7b35c9", "#b45309", "#be185d", "#3f6212", "#4d5f7a", "#0e7490"];
const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H"];

const DEMOS: Record<ConceptId, () => ReactNode> = {
  "load-balancing": BalancingDemo,
  "consistent-hashing": HashingDemo,
  "cache-eviction": EvictionDemo,
  "kafka-partitions": PartitionDemo,
  "event-sourcing": EventSourcingDemo,
};

export function ConceptDemo({ id }: { id: ConceptId }) {
  const Demo = DEMOS[id];
  return <Demo />;
}

const Note = ({ children }: { children: ReactNode }) => <p aria-live="polite" className="mt-5 max-w-[65ch] text-lg leading-relaxed">{children}</p>;
const Stage = ({ children }: { children: ReactNode }) => <div className="mt-5 rounded-xl bg-board p-5">{children}</div>;

/** Repeating sizes: every third request is a heavy one, which is what breaks simple turn-taking. */
const REQUEST_SIZES = [5, 1, 1, 6, 1, 1, 4, 1, 2];
const VISITORS = [0, 3, 0, 1, 3, 0, 2, 0, 6];
const METHODS: Record<Balancing, { label: string; note: string }> = {
  "round-robin": { label: "Take turns", note: "Round robin is simple and fair in number, but not in work. Every third request here is heavy, and they all land on server A." },
  "least-busy": { label: "Least busy", note: "Each request goes to the shortest line. This copes well with requests of different sizes, and needs the balancer to keep count." },
  "ip-hash": { label: "Same visitor, same server", note: "Useful when a server remembers its visitors. But one very active visitor fills one server, and if it dies its visitors lose their session." },
};

function BalancingDemo() {
  const [method, setMethod] = useState<Balancing>("round-robin");
  const [queues, setQueues] = useState([0, 0, 0]);
  const [turn, setTurn] = useState(0);

  function send(times: number) {
    let next = [...queues];
    for (let i = 0; i < times; i++) {
      const at = turn + i;
      const server = chooseServer(method, next, at, VISITORS[at % VISITORS.length]);
      next = next.map((queue, s) => Math.max(0, queue + (s === server ? REQUEST_SIZES[at % REQUEST_SIZES.length] : 0) - 1));
    }
    setQueues(next);
    setTurn(turn + times);
  }
  function choose(next: Balancing) {
    setMethod(next);
    setQueues([0, 0, 0]);
    setTurn(0);
  }
  return (
    <>
      <Choice hideLabel label="Method" value={method} options={(Object.keys(METHODS) as Balancing[]).map((value) => ({ value, label: METHODS[value].label }))} onChange={choose} />
      <Stage>
        <ul className="space-y-4">
          {queues.map((queue, i) => (
            <li key={LETTERS[i]} className="flex items-center gap-4">
              <span className="w-20 font-bold">Server {LETTERS[i]}</span>
              <span className="flex flex-1 flex-wrap gap-1" aria-hidden>{Array.from({ length: Math.min(queue, 60) }, (_, n) => <span key={n} className="size-5 rounded bg-ink" />)}</span>
              <span className="tabular-nums">{queue} waiting</span>
            </li>
          ))}
        </ul>
      </Stage>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button tone="primary" onClick={() => send(1)}>Send a request</Button>
        <Button onClick={() => send(12)}>Send 12</Button>
        <Button onClick={() => choose(method)}>Reset</Button>
        <span>Next request: size {REQUEST_SIZES[turn % REQUEST_SIZES.length]}</span>
      </div>
      <Note>{METHODS[method].note}</Note>
    </>
  );
}

const KEYS = Array.from({ length: 24 }, (_, i) => `user-${i + 1}`);

function HashingDemo() {
  const [method, setMethod] = useState<"ring" | "modulo">("modulo");
  const [count, setCount] = useState(4);
  const [previous, setPrevious] = useState(4);
  const owner = method === "ring" ? ringOwner : moduloOwner;
  const servers = LETTERS.slice(0, count);
  const before = LETTERS.slice(0, previous);
  const moved = KEYS.filter((key) => owner(key, servers) !== owner(key, before));
  const point = (name: string, radius: number) => {
    const angle = ((ringPosition(name) - 90) * Math.PI) / 180;
    return { x: 160 + radius * Math.cos(angle), y: 160 + radius * Math.sin(angle) };
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-5">
        <Choice hideLabel label="Method" value={method} options={[{ value: "modulo", label: "Hash, then divide" }, { value: "ring", label: "Consistent hashing" }]} onChange={(value) => { setMethod(value); setPrevious(count); }} />
        <Stepper label="Servers" value={count} min={2} max={8} onChange={(value) => { setPrevious(count); setCount(value); }} />
      </div>
      <Stage>
        <div className="grid items-center gap-6 md:grid-cols-[20rem_1fr]">
          {method === "ring" ? (
            <svg viewBox="0 0 320 320" role="img" aria-label="Keys and servers placed on a ring" className="w-full">
              <circle cx={160} cy={160} r={110} fill="none" strokeWidth={3} className="stroke-rule" />
              {KEYS.map((key) => { const { x, y } = point(key, 110); return <circle key={key} cx={x} cy={y} r={moved.includes(key) ? 7 : 5} fill={COLOURS[LETTERS.indexOf(owner(key, servers))]} stroke={moved.includes(key) ? "#14233b" : "white"} strokeWidth={2} />; })}
              {servers.map((server, i) => { const { x, y } = point(server, 138); return <g key={server}><rect x={x - 13} y={y - 13} width={26} height={26} rx={6} fill={COLOURS[i]} /><text x={x} y={y + 5} textAnchor="middle" fontSize={15} fontWeight={700} fill="white">{server}</text></g>; })}
            </svg>
          ) : <p className="text-lg leading-relaxed">Each key becomes a number. Divide by {count}, and the remainder says which server keeps it. When the number of servers changes, nearly every remainder changes too.</p>}
          <ul className="space-y-2">
            {servers.map((server, i) => (
              <li key={server} className="flex items-start gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded font-bold text-white" style={{ background: COLOURS[i] }}>{server}</span>
                <span className="flex flex-wrap gap-1 text-sm">{KEYS.filter((key) => owner(key, servers) === server).map((key) => <span key={key} className={`rounded px-1.5 py-0.5 ${moved.includes(key) ? "bg-ink font-bold text-white" : "bg-paper"}`}>{key.replace("user-", "")}</span>)}</span>
              </li>
            ))}
          </ul>
        </div>
      </Stage>
      <Note>
        {previous === count ? "Add or remove a server and see which keys must move. Moved keys turn dark. " : <><strong>{moved.length} of {KEYS.length} keys moved.</strong>{" "}</>}
        {method === "ring" ? "On the ring, each key belongs to the next server clockwise. A new server takes keys only from its neighbour. Real systems put each server on the ring many times, so the shares are even." : "For a cache, every moved key is a miss, so adding one server can flood your database. Try consistent hashing next."}
      </Note>
    </>
  );
}

const VIDEOS = ["Cricket", "News", "Music", "Cooking", "Travel", "Comedy"];
const CACHE_SIZE = 3;
const RULES: Record<Eviction, { label: string; note: string }> = {
  LRU: { label: "Least recently used", note: "Throws away what was not asked for the longest. A good default, because people tend to want again what they wanted just now." },
  LFU: { label: "Least often used", note: "Throws away what was asked for the fewest times. Protects steady favourites, but old hits can stay too long." },
  FIFO: { label: "First in, first out", note: "Throws away the oldest entry, however popular. It is simple, and often throws out the wrong thing." },
};

function EvictionDemo() {
  const [policy, setPolicy] = useState<Eviction>("LRU");
  const [entries, setEntries] = useState<CacheEntry[]>([]);
  const [log, setLog] = useState<{ hits: number; total: number; message: string }>({ hits: 0, total: 0, message: "The cache is empty. Ask for a video." });

  function ask(key: string) {
    const result = requestKey(entries, key, log.total + 1, CACHE_SIZE, policy);
    setEntries(result.entries);
    const message = result.hit ? `${key} was in the cache: a hit.` : `${key} was not there: a miss.${result.evicted ? ` ${result.evicted} was thrown out to make room.` : ""}`;
    setLog({ hits: log.hits + Number(result.hit), total: log.total + 1, message });
  }
  return (
    <>
      <Choice hideLabel label="Rule" value={policy} options={(Object.keys(RULES) as Eviction[]).map((value) => ({ value, label: RULES[value].label }))} onChange={(value) => { setPolicy(value); setEntries([]); setLog({ hits: 0, total: 0, message: "New rule, empty cache. Ask for a video." }); }} />
      <Stage>
        <p className="font-semibold">Room for {CACHE_SIZE} videos</p>
        <ul className="mt-2 grid grid-cols-3 gap-3">
          {Array.from({ length: CACHE_SIZE }, (_, i) => entries[i]).map((entry, i) => (
            <li key={i} className={`min-h-24 rounded-lg p-3 ${entry ? "bg-paper" : "border-2 border-dashed border-rule"}`}>
              {entry && <><strong className="block">{entry.key}</strong><span className="block text-sm">Asked {entry.uses} time{entry.uses > 1 ? "s" : ""}</span><span className="block text-sm">Last at request {entry.lastUsed}</span></>}
            </li>
          ))}
        </ul>
        <p aria-live="polite" className="mt-4 font-semibold">{log.message}</p>
        <p className="tabular-nums">Hit rate: {log.total ? Math.round((log.hits / log.total) * 100) : 0}% ({log.hits} of {log.total})</p>
      </Stage>
      <div className="mt-4 flex flex-wrap gap-2">{VIDEOS.map((video) => <Button key={video} onClick={() => ask(video)}>{video}</Button>)}</div>
      <Note>{RULES[policy].note}</Note>
    </>
  );
}

function PartitionDemo() {
  const [partitions, setPartitions] = useState(3);
  const [consumers, setConsumers] = useState(2);
  const [events, setEvents] = useState<{ key: string; n: number }[]>([]);
  const assigned = assignPartitions(partitions, consumers);
  const idle = Math.max(0, consumers - partitions);
  const customers = ["Asha", "Ben", "Chen", "Dina", "Emeka"];
  const partitionOf = (key: string) => ringPosition(key) % partitions;

  function produce(key: string) {
    const latest = events.findLast((event) => event.key === key)?.n ?? 0;
    setEvents([...events, { key, n: latest + 1 }].slice(-40));
  }
  return (
    <>
      <div className="flex flex-wrap gap-6">
        <Stepper label="Partitions" value={partitions} min={1} max={6} onChange={(value) => { setPartitions(value); setEvents([]); }} />
        <Stepper label="Consumers in the group" value={consumers} min={1} max={8} onChange={setConsumers} />
      </div>
      <Stage>
        <ul className="space-y-3">
          {assigned.map((consumer, partition) => (
            <li key={partition} className="flex items-center gap-3">
              <span className="w-24 shrink-0 font-semibold">Partition {partition + 1}</span>
              <span className="flex min-h-9 flex-1 flex-wrap items-center gap-1 rounded-lg bg-paper px-2 py-1">{events.filter((event) => partitionOf(event.key) === partition).map((event) => <span key={`${event.key}-${event.n}`} className="rounded bg-ink px-1.5 text-sm text-white">{event.key} {event.n}</span>)}</span>
              {consumer !== null && <span className="w-30 shrink-0 rounded-lg px-2 py-1.5 text-center text-sm font-bold text-white" style={{ background: COLOURS[consumer] }}>Consumer {consumer + 1}</span>}
            </li>
          ))}
        </ul>
        {idle > 0 && <p className="mt-4 font-semibold text-danger">{idle} consumer{idle > 1 ? "s have" : " has"} nothing to read.</p>}
      </Stage>
      <div className="mt-4 flex flex-wrap items-center gap-2"><span>Add an order from</span>{customers.map((customer) => <Button key={customer} onClick={() => produce(customer)}>{customer}</Button>)}</div>
      <Note>The key (here, the customer) picks the partition, so all of Asha’s orders stay in one line and in order. Orders in different partitions have no order between them. One partition is read by one consumer of a group, so consumers beyond the number of partitions sit idle.</Note>
    </>
  );
}

const EVENT_TEXT = (event: AccountEvent) => (event.type === "opened" ? "Account opened" : `${{ deposited: "Deposited", withdrew: "Withdrew", fee: "Fee charged" }[event.type]} $${event.amount}`);

function EventSourcingDemo() {
  const [events, setEvents] = useState<AccountEvent[]>([{ type: "opened" }, { type: "deposited", amount: 100 }, { type: "fee", amount: 5 }]);
  const [upTo, setUpTo] = useState(3);
  const [fixed, setFixed] = useState(false);
  const add = (event: AccountEvent) => { setEvents([...events, event]); setUpTo(events.length + 1); };
  const seen = events.slice(0, upTo);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => add({ type: "deposited", amount: 50 })}>Deposit $50</Button>
        <Button onClick={() => add({ type: "withdrew", amount: 20 })}>Withdraw $20</Button>
        <Button onClick={() => add({ type: "fee", amount: 5 })}>Charge a $5 fee</Button>
      </div>
      <Stage>
        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <h2 className="text-lg">What is stored: the facts</h2>
            <ol className="mt-2 max-h-72 space-y-1.5 overflow-y-auto">{events.map((event, i) => <li key={i} className={`rounded-lg bg-paper px-3 py-2 ${i >= upTo ? "opacity-35" : ""}`}><span className="mr-2 font-bold tabular-nums">{i + 1}</span>{EVENT_TEXT(event)}</li>)}</ol>
          </div>
          <div>
            <h2 className="text-lg">What is calculated: the balance</h2>
            <p aria-live="polite" className="mt-2 text-6xl font-extrabold tabular-nums">${replay(seen, fixed)}</p>
            <label className="mt-5 block"><span className="font-semibold">Travel in time: after event {upTo}</span><input type="range" min={1} max={events.length} value={upTo} onChange={(event) => setUpTo(Number(event.target.value))} /></label>
            <Button className="mt-4" aria-pressed={fixed} onClick={() => setFixed(!fixed)}>{fixed ? "Go back to the old rule" : "Fees were a mistake: fix the code and replay"}</Button>
          </div>
        </div>
      </Stage>
      <Note>A normal table keeps only the latest balance, so the past is gone. Here each change is added and never edited. Any past moment can be rebuilt, and after fixing a bug you replay the same facts to get correct results.</Note>
    </>
  );
}
