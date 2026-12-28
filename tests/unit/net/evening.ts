/** Several devices, a server and a net between them, all in one process. Bots sit at the devices and see what a person there would see. */
import { botInput, createBrain, type GameEvent } from '../../../src/sim';
import { Client } from '../../../src/net/client';
import { sumOf } from '../../../src/net/copy';
import { toServer, type ToDevice } from '../../../src/net/messages';
import { Line, row, type LineShape } from 'couchgames-sdk/net';
import { Room, type Device } from '../../../src/net/room';
import { pack } from '../../../src/net/stage';

export const ARENAS = ['sands', 'gates'];
export interface Player { client: Client; people: string[]; events: GameEvent[]; seen: string[]; revived: number; cut(): void; join(): void; cost: number; /** What the people here hold in this picture */ pressed: number[] }

/** Texts, as in real life: nobody shares an object with somebody else */
class Net {
  now = 0;
  private readonly waiting: { at: number; arrive(): void }[] = [];
  private readonly random: () => number;
  constructor(seed: number) { this.random = row(seed); for (let i = 0; i < 9; i++) this.random(); }
  way(shape: LineShape, arrive: (text: string) => void): (message: object) => void {
    const line = new Line(shape, this.random);
    return (message) => { const text = JSON.stringify(message); this.waiting.push({ at: line.arrival(this.now * 1000) / 1000, arrive: () => arrive(text) }); };
  }
  pass(seconds: number): void {
    this.now += seconds;
    const due = this.waiting.filter((w) => w.at <= this.now).sort((a, b) => a.at - b.at);
    this.waiting.splice(0, this.waiting.length, ...this.waiting.filter((w) => w.at > this.now));
    for (const w of due) w.arrive();
  }
}

export function evening(lines: readonly LineShape[], { seed = 1, perDevice = 1, rounds = 50, rate = 60, fill = 0 } = {}) {
  const net = new Net(seed), sums = new Map<number, number>();
  const room = new Room({ version: 'x', seed: () => seed, fill: (people, count) => [...people, ...Array.from({ length: count }, (_, i) => ({ id: `bot-${i}`, name: 'Bot', color: '#000000', bot: true }))], color: () => '#123456' });
  const players = lines.map((line, d): Player => {
    const people = Array.from({ length: perDevice }, (_, i) => `p${d}${i}`);
    let device: Device | null = null, up: ((message: object) => void) | null = null;
    const client = new Client((message) => up?.(message));
    client.sits(people);
    const player: Player = {
      client, people, events: [], seen: [], revived: 0, cost: 0, pressed: [],
      cut() { if (device) room.close(device); device = up = null; },
      join() {
        const mine: Device = { send: () => undefined };
        device = mine;
        const down = net.way(line, (text) => { if (device === mine) client.receive(JSON.parse(text) as ToDevice); });
        mine.send = down;
        up = net.way(line, (text) => { const m = toServer(text, ARENAS); if (!m) throw new Error(`not understood: ${text}`); if (device === mine) room.receive(mine, m); });
        client.opened();
        up({ t: 'hi', version: 'x', room: 'r', seats: people.map((id) => ({ id, key: `k${id}`, name: id, color: `#00000${d}` })), group: { revision: 1, people: [] } });
      },
    };
    player.join();
    return player;
  });
  const brains = new Map(players.flatMap((p) => p.people.map((id, i) => [id, createBrain('hard', seed * 100 + i)] as const)));
  let ticks = 0, picture = 0;
  const pass = (seconds: number, each?: () => void): void => {
    const until = net.now + seconds;
    while (net.now < until) {
      net.pass(1 / 240);
      if (net.now * 60 >= ticks + 1) { ticks++; room.step(); sums.set(room.stage.tick, sumOf(room.stage)); }
      if (net.now * rate < picture + 1) continue;
      picture++;
      for (const p of players) {
        const from = performance.now(), before = p.client.shown();
        p.pressed = p.people.map((id) => {
          const f = before?.world.fighters.find((o) => o.person === id);
          return pack(before && f ? botInput(before.world, f.id, brains.get(id)!) : { moveX: 0, moveY: 0, lookX: 0, lookY: 0, hand: [false, false], throw: [false, false], roll: false, jump: false });
        });
        p.client.pass(1 / rate, () => Object.fromEntries(p.people.map((id, i) => [id, p.pressed[i]!])));
        const shown = p.client.shown();
        p.cost += performance.now() - from;
        p.events.push(...p.client.happened());
        shown?.world.fighters.forEach((f, i) => {
          const now = `${shown.stage.round} ${f.state === 'dead'}`;
          if (p.seen[i]?.endsWith('true') && p.seen[i] === `${shown.stage.round} true` && f.state !== 'dead') p.revived++;
          p.seen[i] = now;
        });
      }
      each?.();
    }
  };
  const go = (): void => room.receive(room_any(), { t: 'go', wish: { goal: { kind: 'first', rounds }, arenas: ARENAS, fill, grade: 'hard' } });
  // Whoever is connected may begin
  const room_any = (): Device => Array.from((room as unknown as { devices: Map<Device, unknown> }).devices.keys())[0]!;
  return { now: () => net.now, room, players, sums, pass, go };
}
export const report = (p: Player, seconds: number) => {
  const { counts, roundTrip } = p.client, far = counts.far.slice().sort((a, b) => a - b), at = (q: number): number => Number((far[Math.floor(far.length * q)] ?? 0).toFixed(3));
  return {
    trip: Math.round(roundTrip * 1000), ahead: Number((counts.depth / seconds / 60).toFixed(1)), againPerS: Number((counts.again / seconds).toFixed(1)), deepest: counts.longest,
    half: at(0.5), p95: at(0.95), p99: at(0.99), most: at(0.9999), over30cmPerMin: Math.round((far.filter((f) => f > 0.3).length / seconds) * 60),
    waitedPct: Number(((counts.waited / seconds) * 100).toFixed(1)), latePct: Number(((counts.late / seconds / 60) * 100).toFixed(2)), revived: p.revived, differed: counts.differed, msPerPicture: Number((p.cost / seconds / 60).toFixed(2)),
  };
};
