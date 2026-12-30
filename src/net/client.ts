/**
 * The side of a device, without any network. "The server" is whoever puts the inputs in order (room.ts), which may be the page of
 * somebody, also this one. It has two stages: `sure` follows the orders of the server, `guess` is ahead of it with the
 * inputs of the people here and what the others did last. If an order says something else than was guessed, the guess is made anew from
 * the sure one. Own inputs count some ticks later, the same for how they are guessed and how they are sent, so most guesses are right.
 */
import { numbers, remember, turnTo, type Before, type GameEvent, type Going, type World } from '../sim';
import { copyStage, read, sumOf } from './copy';
import { MOST_ORDERS, type Have, type Member, type ToDevice, type ToServer, type Wish } from './messages';
import { createStage, NOTHING, slowOf, tick, type Order, type Shown, type Source, type Stage } from './stage';

const SECOND = numbers.STEPS_PER_SECOND;
/** So many ticks are guessed at most. After that the picture waits for the server. */
export const MOST_GUESSED = 24;
/** Own inputs count so many ticks later, by how long the way there and back is, in seconds */
const DELAYS: readonly (readonly [number, number])[] = [[0.045, 2], [0.09, 3], [Infinity, 4]];
/** Inputs should be there so many ticks before they are needed */
const EARLY = 1;
/** Wrong places move to the right ones: a tenth of it is left after this time. Further than FAR metres they jump. */
const SOFT = 0.1, FAR = 3;
/** The same thing may happen a little earlier or later in the next guess */
const SAME = 8;
const FORGET = 2 * SECOND;
/** Inputs may be lost on their way. So many ticks before are said again with every new one. */
const AGAIN = 3;
/** So long may the last orders be as a text, so that they fit into one message with the inputs */
const MOST_TEXT = 9000;

/** What cannot be taken back is only told once the server has said it */
export const isFinal = (e: GameEvent): boolean => {
  switch (e.type) {
    case 'death': case 'twoLeft': case 'roundStart': case 'roundOver': return true;
    case 'hit': return e.kills;
    default: return false;
  }
};
const nameOf = (e: GameEvent): string => {
  switch (e.type) {
    case 'clash': return `clash ${e.a} ${e.b}`;
    case 'edge': case 'wall': case 'land': return `${e.type} ${e.thing}`;
    case 'box': return `box ${e.x} ${e.y}`;
    case 'stoneThrown': case 'stoneLands': return `${e.type} ${e.from} ${e.from < 0 ? e.x.toFixed(1) : ''}`;
    case 'twoLeft': case 'roundStart': case 'roundOver': return e.type;
    default: return `${e.type} ${e.who}`;
  }
};

interface Guessed { inputs: Record<string, number> }

export class Client implements Source {
  sure: Stage = createStage();
  turned = (): void => {};
  private guess: Stage = this.sure;
  /** The tick that is seen, with its fraction */
  private now = 0;
  private before: Before = { step: 0, fighters: [], things: new Map() };
  private people: string[] = [];
  private own = new Map<number, Record<string, number>>();
  private sentTo = 0;
  private readonly guessed = new Map<number, Guessed>();
  private wrong = false;
  private readonly told: { name: string; tick: number }[] = [];
  private events: GameEvent[] = [];
  private hurry = 0;
  private sinceWhole = 0;
  /** It has just been set to another time */
  private stepped = false;
  private delay = 3;
  private trip = 0;
  /** The last orders. Whoever goes on for the one who gave them may not know them all. */
  private past: Order[] = [];
  /** Some are missing, and the server has been asked for them */
  private asked = false;
  private readonly off = new Map<string, Off>();
  members: readonly Member[] = [];
  refused: string | null = null;
  /** There was a whole stage since the line was opened */
  ready = false;
  /** For measuring */
  readonly counts = { ticks: 0, again: 0, longest: 0, far: [] as number[], differed: 0, waited: 0, depth: 0, late: 0 };

  /** quick: may be lost, but must not wait for anything */
  constructor(private readonly send: (message: ToServer, quick: boolean) => void) {}

  /** Who sits here, in the order of their seats */
  sits(people: readonly string[]): void { this.people = people.slice(); }
  /** It begins anew, in another room or at another place */
  opened(): void { this.ready = this.asked = false; }
  /** A match, please. It begins with an order, for everybody. */
  go(wish: Wish): void { this.send({ t: 'go', wish }, false); }
  /** No match any more, for everybody */
  stop(): void { this.send({ t: 'stop' }, false); }
  /** Nothing comes from the server any more, the fight stands still */
  get waiting(): boolean { return !this.ready || this.now >= this.sure.tick + MOST_GUESSED; }
  /** Nobody fights at this moment */
  private get quiet(): boolean { const { match, counted } = this.sure; return !match || !!match.winner || counted; }
  /** Seconds there and back */
  get roundTrip(): number { return this.trip; }
  set roundTrip(seconds: number) {
    this.trip = seconds;
    this.delay = DELAYS.find(([most]) => seconds < most)![1];
  }

  receive(message: ToDevice): void {
    switch (message.t) {
      case 'whole': this.whole(read(message.stage)); return;
      case 'order': this.order(message.tick, message, message.sum); return;
      case 'room': this.members = message.people; return;
      case 'early': this.inTime(message.ticks); return;
      case 'have': this.asked = true; this.send(this.have(), false); return;
      case 'orders':
        this.asked = false;
        message.orders.forEach((order, i) => this.order(message.from + i, order, undefined));
        // The way may be another one now. While nobody fights the time here is set to it at once, otherwise little by little.
        if (this.quiet) this.sinceWhole = 0;
        return;
      default: this.refused = message.why;
    }
  }

  /** Real time goes on, before every picture. sample: what the people here do now. */
  pass(seconds: number, sample: () => Readonly<Record<string, number>>): void {
    this.sinceWhole += seconds;
    for (const [who, o] of this.off) {
      const left = 0.1 ** (seconds / SOFT);
      for (const k of SOFTLY) o[k] *= left;
      if (SOFTLY.every((k) => Math.abs(o[k]) < 0.002)) this.off.delete(who);
    }
    if (!this.ready) return;
    const until = Math.floor(this.now), slew = Math.sign(this.hurry) * Math.min(Math.abs(this.hurry), seconds * 6);
    this.hurry -= slew;
    const wanted = this.now + seconds * SECOND + slew, most = this.sure.tick + MOST_GUESSED;
    if (wanted > most) this.counts.waited += seconds;
    this.now = Math.max(this.sure.tick, Math.min(most, wanted));
    if (this.wrong || this.guess.tick < this.sure.tick) this.again(Math.min(until, Math.floor(this.now)));
    this.counts.depth += Math.floor(this.now) - this.sure.tick;
    this.goOn(Math.floor(this.now), sample);
  }

  /** Everything that happened since the last question */
  happened(): GameEvent[] { return this.events.splice(0); }

  shown(): Shown | null {
    const { sure, guess } = this;
    if (!sure.world || !guess.world) return null;
    // The next round begins when the server says so
    const stage = guess.round === sure.round && guess.world ? guess : sure, world = stage.world!, early = stage !== sure && world.phase === 'over' && sure.world.phase !== 'over';
    const slow = early ? 1 : slowOf(stage), blend = early ? 1 : Math.min(1, stage.rest + (this.now - Math.floor(this.now)) * Math.min(1, slow));
    if (stage === sure) return { stage, world, before: remember(world), blend: 1, slow };
    const out: World = { ...world, ...(early ? { phase: sure.world.phase, winner: -1 } : {}), fighters: world.fighters.map((f, i) => {
      // Nobody is seen dying who then lives: they stand as they are until the server has said it
      const was = sure.world!.fighters[i]!, g = f.state === 'dead' && was.state !== 'dead' ? { ...was, x: f.x, y: f.y } : f, o = this.off.get(`f${f.id}`);
      return o ? moved(g, o) : g;
    }), things: world.things.map((thing) => { const o = this.off.get(`t${thing.id}`); return o ? { ...thing, x: thing.x + o.x, y: thing.y + o.y } : thing; }) };
    const before: Before = {
      step: this.before.step,
      fighters: this.before.fighters.map((f, i) => { const o = this.off.get(`f${i}`); return o ? moved(f, o) : f; }),
      things: new Map(Array.from(this.before.things, ([id, thing]) => { const o = this.off.get(`t${id}`); return [id, o ? { ...thing, x: thing.x + o.x, y: thing.y + o.y } : thing]; })),
    };
    return { stage, world: out, before, blend, slow };
  }

  private whole(stage: Stage): void {
    this.take(stage);
    this.turned();
  }
  private take(stage: Stage): void {
    const first = !this.ready, far = Math.abs(stage.tick - this.now) > MOST_GUESSED;
    this.sure = stage;
    this.past = [];
    this.ready = true;
    this.asked = false;
    this.guessed.clear();
    this.wrong = true;
    if (!first && !far) return;
    this.own.clear();
    this.off.clear();
    this.now = stage.tick;
    this.sentTo = stage.tick;
    this.sinceWhole = this.hurry = 0;
    this.guess = copyStage(stage);
    if (stage.world) this.before = remember(stage.world);
  }
  private order(at: number, order: Order, sum: number | undefined): void {
    if (!this.ready || at <= this.sure.tick) return;
    if (at !== this.sure.tick + 1) {
      if (!this.asked) this.send(this.have(), false);
      this.asked = true;
      return;
    }
    this.past.push({ ...(order.inputs && { inputs: order.inputs }), ...(order.acts && { acts: order.acts }) });
    if (this.past.length > MOST_ORDERS) this.past.shift();
    tick(this.sure, order, (e) => { if (isFinal(e)) this.events.push(e); else this.tell(e, at); });
    if (sum !== undefined && sum !== sumOf(this.sure)) { this.counts.differed++; this.send({ t: 'whole' }, false); }
    const guessed = this.guessed.get(at);
    this.guessed.delete(at);
    const mine = this.own.get(at);
    if (mine && this.people.some((p) => mine[p] !== (this.sure.inputs[p] ?? NOTHING))) this.counts.late++;
    this.own.delete(at);
    if (order.acts || (guessed && !same(guessed.inputs, this.sure.inputs))) this.wrong = true;
    this.turned();
  }
  /** All that whoever goes on needs to know from here */
  private have(): Have {
    const { past, own, people, ready, sure: { tick: known } } = this, orders: Order[] = [], inputs: number[][] = [];
    if (!ready) return { t: 'have', tick: 0, orders, at: 0, inputs };
    for (let i = past.length - 1, left = MOST_TEXT; i >= 0 && (left -= JSON.stringify(past[i]).length) > 0; i--) orders.unshift(past[i]!);
    let at = this.sentTo + 1;
    for (let of = own.get(at - 1); at - 1 > known && of && inputs.length < 60; of = own.get(at - 1)) { inputs.unshift(people.map((p) => of![p] ?? NOTHING)); at--; }
    return { t: 'have', tick: known, orders, at, inputs };
  }
  /** Once: whatever was told already is not told again when a guess is made anew */
  private tell(e: GameEvent, at: number): void {
    const name = nameOf(e);
    if (this.told.some((o) => o.name === name && Math.abs(o.tick - at) <= SAME)) return;
    this.told.push({ name, tick: at });
    while (this.told.length && this.told[0]!.tick < at - FORGET) this.told.shift();
    this.events.push(e);
  }
  private one(): void {
    const at = this.guess.tick + 1, inputs = this.own.get(at);
    tick(this.guess, inputs ? { inputs } : {}, (e) => { if (!isFinal(e)) this.tell(e, at); }, (world, first) => { if (first) this.before = remember(world); });
    this.guessed.set(at, { inputs: { ...this.guess.inputs } });
    this.counts.ticks++;
  }
  /** The guess anew from what is sure, up to the same tick, and by how much everybody has moved */
  private again(to: number): void {
    const old = this.guess.world, round = this.guess.round, was = placesOf(old);
    this.counts.again++;
    this.counts.longest = Math.max(this.counts.longest, to - this.sure.tick);
    this.guess = copyStage(this.sure);
    this.guessed.clear();
    if (this.guess.world) this.before = remember(this.guess.world);
    while (this.guess.tick < to) this.one();
    this.wrong = false;
    const { world } = this.guess;
    if (!world || !old || this.guess.round !== round) { this.off.clear(); return; }
    let most = 0;
    for (const [who, p] of placesOf(world)) {
      const before = was.get(who);
      if (!before) continue;
      const o = this.off.get(who), dx = short(before.x - p.x, world.arena.width), dy = short(before.y - p.y, world.arena.height);
      if (who.startsWith('f')) most = Math.max(most, Math.sqrt(dx * dx + dy * dy));
      const now: Off = { x: dx, y: dy, angle: turnTo(p.angle, before.angle), vx: before.vx - p.vx, vy: before.vy - p.vy, walked: before.walked - p.walked };
      for (const k of SOFTLY) now[k] += o?.[k] ?? 0;
      if (now.x * now.x + now.y * now.y > FAR * FAR || SOFTLY.every((k) => !now[k])) this.off.delete(who); else this.off.set(who, now);
    }
    this.counts.far.push(most);
  }
  private goOn(to: number, sample: () => Readonly<Record<string, number>>): void {
    if (this.guess.tick >= to && this.sentTo >= to + this.delay) return;
    // Every tick gets one input. When the delay grows one counts twice, when it shrinks one is left out.
    const until = to + this.delay;
    if (this.sentTo < until && this.people.length) {
      const from = Math.max(this.sentTo + 1, until - 30), now = sample(), step = this.people.map((p) => now[p] ?? NOTHING);
      for (let at = from; at <= until; at++) this.own.set(at, Object.fromEntries(this.people.map((p, i) => [p, step[i]!])));
      let first = from;
      while (first > from - AGAIN && first - 1 > this.sure.tick && this.own.has(first - 1)) first--;
      this.send({ t: 'in', at: first, inputs: Array.from({ length: until - first + 1 }, (_, i) => this.people.map((p) => this.own.get(first + i)![p] ?? NOTHING)) }, true);
    }
    this.sentTo = Math.max(this.sentTo, until);
    while (this.guess.tick < to) this.one();
  }
  /** The server says how early the inputs come: this device runs so far ahead that they come just in time */
  private inTime(ticks: number): void {
    const more = EARLY - ticks;
    if (this.sinceWhole < 2) {
      // What is said next is partly from before this step: counted twice it would go too far, and stay there
      if (this.stepped) { this.stepped = false; return; }
      this.stepped = more !== 0;
      this.now += Math.max(this.quiet ? -MOST_GUESSED : -4, Math.min(MOST_GUESSED, more));
      return;
    }
    this.hurry = more > 0 ? Math.min(3, more) : more < -1 ? -0.4 : 0;
  }
}

const short = (d: number, size: number): number => d - Math.round(d / size) * size;
/** What is let go softly: a body that turns, leans or steps in one jump is seen as clearly as one that is somewhere else */
const SOFTLY = ['x', 'y', 'angle', 'vx', 'vy', 'walked'] as const;
type Off = Going;
const moved = <T extends Off>(f: T, o: Off): T => { const to = { ...f }; for (const k of SOFTLY) (to as Off)[k] += o[k]; return to; };
const placesOf = (world: World | null): Map<string, Off> => new Map<string, Off>(world
  ? [...world.fighters.map((f) => [`f${f.id}`, f] as const), ...world.things.map((o) => [`t${o.id}`, { x: o.x, y: o.y, angle: 0, vx: 0, vy: 0, walked: 0 }] as const)] : []);
function same(a: Record<string, number>, b: Record<string, number>): boolean {
  for (const k in b) if ((a[k] ?? NOTHING) !== b[k]) return false;
  return true;
}
