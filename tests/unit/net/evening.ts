/**
 * Several devices, a server and the lines between them, all in one process and in simulated time: the real rooms and sessions of
 * couchgames-sdk/net, the real room and the real clients. Bots sit at the devices and see what a person there would see.
 */
import { Line, row, Session, type DirectEvents, type LineShape, type Rules } from 'couchgames-sdk/net';
import { Rooms } from 'couchgames-sdk/net/server';
import { botInput, createBrain, type GameEvent } from '../../../src/sim';
import { Client } from '../../../src/net/client';
import { sumOf } from '../../../src/net/copy';
import { Joined, type ToServer } from '../../../src/net/messages';
import { Room } from '../../../src/net/room';
import { pack, type Stage } from '../../../src/net/stage';

export const ARENAS = ['sands', 'gates'];
/** Two in the same network */
export const NEAR: LineShape = { ping: 3, jitter: 1 };
const NAME = 'the visit of an evening';

export interface Player {
  client: Client; people: string[]; events: GameEvent[]; seen: string[]; revived: number; cost: number; /** What the people here hold in this picture */ pressed: number[];
  session: Session | null;
  /** Who computed after each change, as this device was told */
  hosts: string[];
  say(message: ToServer): void;
  /** Nothing gets through any more, to nobody, and nobody is told */
  cut(): void;
  /** The page is closed, with a goodbye */
  bye(): void;
  join(): void;
}
/** Its hiccups come at another moment in every evening: the server does things twice a second, and would always meet them in the same way */
class Wire extends Line {
  constructor(shape: LineShape, random: () => number, private readonly shift = 0) { super(shape, random); }
  override arrival(now: number): number { return super.arrival(now + this.shift) - this.shift; }
}

/** near: the devices reach each other directly over such a line, so that one of them may compute. far: these do not. */
export interface EveningOptions { seed?: number; perDevice?: number; rounds?: number; rate?: number; fill?: number; near?: LineShape | null; far?: readonly number[]; /** They come later, with join() */ absent?: readonly number[]; /** Keeps a sum of every tick, which takes most of the time */ sum?: boolean }

export function evening(lines: readonly LineShape[], { seed = 1, perDevice = 1, rounds = 50, rate = 60, fill = 0, near = null, far = [], absent = [], sum = true }: EveningOptions = {}) {
  let ms = 0, order = 0;
  const random = row(seed), due: { at: number; n: number; what(): void }[] = [], sums = new Map<number, number>();
  for (let i = 0; i < 9; i++) random();
  const shift = row(seed * 104729)() * 6000;
  const at = (time: number, what: () => void): void => { due.push({ at: time, n: order++, what }); };
  /** Everything that was computed for all, wherever, in the order in which it was: [tick, sum] */
  const rules: Rules = {
    step: 1000 / 60, places: 24, state: 200_000,
    make: (out) => new Room(out, { seed: () => seed, fill: (people, count) => [...people, ...Array.from({ length: count }, (_, i) => ({ id: `bot-${i}`, name: 'Bot', color: '#000000', bot: true }))], color: () => '#123456' }),
  };
  const rooms = new Rooms(rules, { build: 'x', random });
  /** The calls between two pages, by what only both of them know */
  const calls = new Map<number, { wire: DirectEvents; from: number; back: Wire }>();

  const players = lines.map((line, d): Player => {
    const people = Array.from({ length: perDevice }, (_, i) => `p${d}${i}`);
    let page = 0, pulled = 0, token = '', joined = new Joined();
    const client = new Client((message, quick) => player.session?.send(JSON.stringify(message), quick));
    client.sits(people);
    const player: Player = {
      client, people, events: [], seen: [], revived: 0, cost: 0, pressed: [], session: null, hosts: [],
      say: (message) => player.session?.send(JSON.stringify(message)),
      cut() { pulled = page++; player.session = null; },
      bye() { player.session?.bye(); at(ms, () => { page++; player.session = null; }); },
      join() {
        const mine = ++page, alive = (): boolean => page === mine;
        joined = new Joined();
        client.opened();
        const session: Session = new Session({
          now: () => ms,
          server(events) {
            const there = new Wire(line, random, shift), here = new Wire(line, random, shift);
            let open = true, over = false;
            const close = (): void => { if (open) { open = false; at(here.arrival(ms), () => { if (alive()) events.closed(); }); } };
            const connection = rooms.connect({ backlog: 0, close, send: (data) => { if (open) at(here.arrival(ms), () => { if (alive()) events.message(data); }); } }, '', ms);
            at(there.arrival(ms) + line.ping / 2, () => { if (alive()) events.open(); });
            return { backlog: 0, close: () => { open = false; at(there.arrival(ms), () => { over = true; if (pulled !== mine) connection.closed(ms); }); }, send: (data) => { at(there.arrival(ms), () => { if (pulled !== mine && !over && !connection.message(data, ms)) throw new Error('sent away'); }); } };
          },
          direct: near && !far.includes(d) ? (events, begins) => {
            const shape = near;
            let to: { wire: DirectEvents; line: Wire } | null = null, over = false;
            const id = Math.floor(random() * 2 ** 31), wire: DirectEvents = { signal: (data) => events.signal(data), open: () => { if (alive() && !over) events.open(); }, message: (data) => { if (alive() && !over) events.message(data); }, closed: () => { if (alive() && !over) { over = true; events.closed(); } } };
            if (begins) at(ms + 1, () => { calls.set(id, { wire, from: d, back: new Wire(shape, random) }); if (alive()) events.signal({ type: 'offer', call: id }); });
            return {
              backlog: 0,
              signal(data) {
                const { call, answers } = data as { call: number; answers?: number };
                if (answers !== undefined) { to = { wire: calls.get(answers)!.wire, line: new Wire(shape, random) }; events.open(); return; }
                const other = calls.get(call);
                if (!other) return;
                to = { wire: other.wire, line: new Wire(shape, random) };
                calls.set(id, { wire, from: d, back: other.back });
                events.signal({ answers: id });
                at(ms + 5, () => wire.open());
              },
              send(data, quick) {
                const { wire: other, line: way } = to ?? {};
                if (over || !other || !way) return;
                // What is quick waits for nothing, and one in a hundred is lost
                if (quick && random() < 0.01) return;
                at(quick ? ms + shape.ping / 2 + random() * (shape.jitter ?? 0) : way.arrival(ms), () => { if (!over) other.message(data); });
              },
              close() { if (over) return; over = true; const other = to?.wire; at(ms + 2, () => other?.closed()); },
            };
          } : null,
        }, { build: 'x', into: token ? { token } : { name: NAME }, rules, score: near && !far.includes(d) ? 50 - d : 0 }, {
          message(data) { const message = joined.add(String(data)); if (message) client.receive(message); },
          anew() { joined.clear(); at(ms, () => player.hosts.push(session.computes)); },
          changed() { token = session.token || token; },
        });
        player.session = session;
        player.say({ t: 'hi', seats: people.map((id) => ({ id, key: `k${id}`, name: id, color: `#00000${d}` })), group: { revision: 1, people: [] } });
      },
    };
    if (!absent.includes(d)) player.join();
    return player;
  });
  const brains = new Map(players.flatMap((p) => p.people.map((id, i) => [id, createBrain('hard', seed * 100 + i)] as const)));
  /** The room, wherever it is computed. null: nowhere at this moment. */
  const room = (): Room | null => {
    type Holder = { runner: { game: Room } | null; held?: unknown };
    const own = rooms.find(`name ${NAME}`) as unknown as Holder | undefined;
    return own?.runner?.game ?? players.map((p) => (p.session as unknown as Holder | null)?.runner?.game).find((g) => g) ?? null;
  };
  let picture = 0, last = -1;
  /** Nobody's pictures come in step with the server or with each other: quarters of a tick, as the seed says */
  const chance = row(seed * 7919), phases = lines.map(() => Math.floor((chance(), chance(), chance()) * 4));
  let quarters = 0;
  const show = (p: Player): void => {
    const from = performance.now(), before = p.client.shown();
    p.pressed = p.people.map((id) => {
      const f = before?.world.fighters.find((o) => o.person === id);
      return pack(before && f ? botInput(before.world, f.id, brains.get(id)!) : { moveX: 0, moveY: 0, lookX: 0, lookY: 0, hand: [false, false], throw: [false, false], roll: false, jump: false, block: false });
    });
    if (p.session && p.session.way !== null) p.client.roundTrip = p.session.way / 1000;
    p.client.pass(1 / rate, () => Object.fromEntries(p.people.map((id, i) => [id, p.pressed[i]!])));
    const shown = p.client.shown();
    p.cost += performance.now() - from;
    p.events.push(...p.client.happened());
    shown?.world.fighters.forEach((f, i) => {
      const now = `${shown.stage.round} ${f.state === 'dead'}`;
      if (p.seen[i]?.endsWith('true') && p.seen[i] === `${shown.stage.round} true` && f.state !== 'dead') p.revived++;
      p.seen[i] = now;
    });
  };
  const pass = (seconds: number, each?: () => void): void => {
    const until = ms + seconds * 1000 - 1e-6;
    while (ms < until) {
      ms += 1000 / 240;
      const now = due.filter((w) => w.at <= ms).sort((a, b) => a.at - b.at || a.n - b.n);
      if (now.length) due.splice(0, due.length, ...due.filter((w) => w.at > ms));
      for (const w of now) w.what();
      rooms.turn(ms);
      for (const p of players) p.session?.turn();
      const stage = room()?.stage;
      if (sum && stage && stage.tick !== last) { last = stage.tick; sums.set(last, sumOf(stage)); }
      quarters++;
      players.forEach((p, i) => { if (quarters % (240 / rate) === phases[i]! % (240 / rate)) show(p); });
      if ((ms / 1000) * rate < picture + 1) continue;
      picture++;
      each?.();
    }
  };
  const go = (): void => players.find((p) => p.session)!.say({ t: 'go', wish: { goal: { kind: 'first', rounds }, arenas: ARENAS, fill, grade: 'hard' } });
  return { now: () => ms / 1000, rooms, room, get stage(): Stage { return room()!.stage; }, players, sums, pass, go };
}
export const report = (p: Player, seconds: number) => {
  const { counts, roundTrip } = p.client, far = counts.far.slice().sort((a, b) => a - b), at = (q: number): number => Number((far[Math.floor(far.length * q)] ?? 0).toFixed(3));
  return {
    trip: Math.round(roundTrip * 1000), ahead: Number((counts.depth / seconds / 60).toFixed(1)), againPerS: Number((counts.again / seconds).toFixed(1)), deepest: counts.longest,
    half: at(0.5), p95: at(0.95), p99: at(0.99), most: at(0.9999), over30cmPerMin: Math.round((far.filter((f) => f > 0.3).length / seconds) * 60),
    waitedPct: Number(((counts.waited / seconds) * 100).toFixed(1)), latePct: Number(((counts.late / seconds / 60) * 100).toFixed(2)), revived: p.revived, differed: counts.differed, msPerPicture: Number((p.cost / seconds / 60).toFixed(2)),
  };
};
