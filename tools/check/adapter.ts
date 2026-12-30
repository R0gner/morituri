/**
 * What Morituri says about itself to `couchgames-check/check`: how a game is played without a clock, what can be seen in a picture, and
 * what is fine. The whole picture as the game makes it, only that nobody draws it. `npm run look`, and tests/unit/view/steady.test.ts.
 *
 * Whoever puts it together takes the renderer and the model from pretended.ts instead of the real ones.
 */
import type { Exception, Happened, Moment, Play, Recording, Start, Subject, Thing as Drawn } from 'couchgames-check/check';
import { record } from 'couchgames-check/check';
import { Quaternion, Vector3, type Matrix4 } from 'three/webgpu';
import { Game } from '../../src/game';
import { NOTHING, pack, unpack, type Stage } from '../../src/net/stage';
import { emptyInput, numbers, type Frame, type GameEvent, type Input, type MatchOptions, type Person, type Thing, type World } from '../../src/sim';
import { createView } from '../../src/view';
import { Figure } from '../../src/view/fighter/figure';
import { Pen } from '../../src/view/pen';
import { Things } from '../../src/view/things';
import eight from '../../tests/plays/eight-bots.json';
import two from '../../tests/plays/two-people.json';
import { browser, place, sameChance } from './pretended';

/** What a device says: who, and what they hold from now on, as `pack()` makes it */
export type Said = readonly [person: string, input: number];
interface Setup { people: number; bots: number; arenas: string[]; rounds: number }

const at = new Vector3(), turn = new Quaternion(), size = new Vector3();
const drawn = (id: string, kind: string, large: number, matrix: Readonly<Matrix4>): Drawn => { matrix.decompose(at, turn, size); return { id, kind, at: at.toArray(), size: large, turn: turn.toArray() }; };
const body = (n: number): string[] => [`head ${n}`, `chest ${n}`, `left hand ${n}`, `right hand ${n}`];
/** The things an event is about. What is taken or falls has no id in the event: it is one of this kind that is new or not there any more. */
function told(e: GameEvent, changed: ReadonlyMap<string, string>): Happened {
  const all = e as Partial<Record<'who' | 'by' | 'a' | 'b' | 'on' | 'thing', number> & { kind: string }>, who = [all.who, all.by, all.a, all.b, all.on].filter((n) => n !== undefined);
  const same = Array.from(changed).filter(([, kind]) => kind === all.kind).map(([id]) => id);
  return { name: e.type, of: [...who.flatMap(body), ...same, ...(all.thing === undefined ? [] : [`thing ${all.thing}`])] };
}

/** What the rules have no event for, and an exception below needs */
class Moves {
  private readonly last = new Map<number, { phase: string | null; vx: number; vy: number; dx: number; dy: number; turns: number[] }>();
  private falling = new Set<number>();
  private phase = '';
  next({ fighters, things, step, phase: now }: World): Happened[] {
    const over = now === 'over' && this.phase === 'fight' ? [{ name: 'last kill' }] : [];
    this.phase = now;
    const was = this.falling, falls = things.filter((t) => t.falls > 0 && !was.has(t.id)).map((t) => ({ name: 'falls', of: [`thing ${t.id}`] }));
    this.falling = new Set(things.filter((t) => t.falls > 0).map((t) => t.id));
    return [...over, ...falls, ...fighters.flatMap(({ id, phase, vx, vy }) => {
      const was = this.last.get(id), dx = was ? vx - was.vx : 0, dy = was ? vy - was.vy : 0, more = Math.hypot(dx, dy) > 0.3, out: Happened[] = [];
      if (was && phase === 'windup' && was.phase !== 'windup') out.push({ name: 'winds up', of: body(id) });
      // Three times in a third of a second another way than just before
      const turned = !!was && more && dx * was.dx + dy * was.dy < 0, turns = [...(was?.turns ?? []), ...(turned ? [step] : [])].filter((n) => step - n < 20);
      if (turned && turns.length >= 3) out.push({ name: 'dithers', of: body(id) });
      this.last.set(id, { phase, vx, vy, dx: more || !was ? dx : was.dx, dy: more || !was ? dy : was.dy, turns });
      return out;
    })];
  }
}

/** Looks at the picture while it is made: the places are only there then */
class Lens {
  things: Drawn[] = [];
  private pieces = 0;
  private frame: Frame | null = null;
  private begun = false;                            // a new round since the last picture
  private moves = new Moves();
  private lay = new Map<string, string>();          // what there was in the last picture, and of which kind
  private readonly undo: (() => void)[] = [];
  private view: Awaited<ReturnType<typeof createView>> | null = null;

  constructor() {
    const lens = this;
    this.behind(Figure.prototype, 'show', function (this: Figure, [f]) {
      const { id, holds: [left, right] } = f;
      lens.things.push(drawn(`head ${id}`, 'head', 0.3, this.head), { id: `chest ${id}`, kind: 'chest', at: this.chest.toArray(), size: 0.4 });
      if (left) lens.things.push(drawn(`left hand ${id}`, 'hand', 0.2, this.hands[0]));
      if (right) lens.things.push(drawn(`right hand ${id}`, 'hand', 0.2, this.hands[1]));
    });
    this.behind(Things.prototype as unknown as { solid(t: Thing): void }, 'solid', function (this: object, [t]) { lens.things.push(drawn(`thing ${t.id}`, 'thing', 0.8, (this as { matrix: Matrix4 }).matrix)); });
    this.behind(Pen.prototype, 'draw', () => { lens.pieces++; });
  }
  /** Calls `then` after every call of that method */
  private behind<T extends object, K extends keyof T>(of: T, name: K, then: (this: T, args: T[K] extends (...args: infer A) => unknown ? A : never) => void): void {
    const own = of[name] as (...args: unknown[]) => unknown;
    of[name] = function (this: T, ...args: unknown[]) { const out = own.apply(this, args); then.call(this, args as never); return out; } as T[K];
    this.undo.push(() => { of[name] = own as T[K]; });
  }
  async parts() {
    this.view = await createView(place, '', null);
    return [{ name: 'before', begin: () => { this.begun = true; }, show: (frame: Frame) => { this.frame = frame; this.things = []; this.pieces = 0; } }, this.view];
  }
  moment(): Moment {
    const { frame, view, things } = this;
    if (!frame || !view) return { things };
    const { world, events } = frame, { width, height } = world.arena, cut = this.begun;
    // Nobody is outside while they fight. For the last kill the camera goes down to two of them.
    if (world.phase === 'fight') this.things = things.map((t) => { if (t.kind !== 'head') return t; const { x, y } = view.spot(t.at[0]! + width / 2, t.at[2]! + height / 2, t.at[1]); return { ...t, screen: [x / place.clientWidth, y / place.clientHeight] }; });
    this.begun = false;
    if (cut) this.moves = new Moves();
    const was = this.lay, now = this.lay = new Map(world.things.map((t) => [`thing ${t.id}`, t.kind])), changed = new Map([...was, ...now].filter(([id]) => !was.has(id) || !now.has(id)));
    return { things: this.things, events: [...events.map((e) => told(e, changed)), ...this.moves.next(world)], counts: { pieces: this.pieces }, cut, around: [width, 0, height] };
  }
  close(): void { for (const back of this.undo.splice(0)) back(); }
}

/** Nothing depends on this number: the limits below were tried with 1 to 25 */
const CHANCE = 1;
async function begin({ seed, setup, pictures }: Start): Promise<Play<Said>> {
  const { people, bots, arenas, rounds } = setup as Setup, held = new Map<string, Input>();
  if (pictures) browser();
  const back = pictures ? sameChance(CHANCE) : () => {};
  const lens = pictures ? new Lens() : null, game = new Game({ parts: lens ? await lens.parts() : [], read: () => held });
  const all: Person[] = Array.from({ length: people + bots }, (_, i) => ({ id: `p${i}`, name: `p${i}`, color: '#d8402f', bot: i >= people }));
  for (const p of all) if (!p.bot) held.set(p.id, emptyInput());
  game.start({ goal: { kind: 'first', rounds }, arenas, seed } satisfies Omit<MatchOptions, 'people'>, all);
  return {
    input: ([person, input]) => { held.set(person, unpack(input)); },
    step: () => game.picture(numbers.STEP),
    // All that is the same on every device, so also all that a step depends on
    state: () => (game as unknown as { local: { sure: Stage } }).local.sure,
    ...(lens && { picture: (seconds: number) => { game.picture(seconds); return lens.moment(); }, end: () => { lens.close(); back(); } }),
  };
}

/** A weapon is the same one before and after, only who draws it changes */
const HANDED_ON: readonly Exception[] = [
  { rule: 'suddenly-there', kind: 'hand', on: 'pickup', reason: 'what lay on the sand is in the hand from now on' },
  { rule: 'suddenly-gone', kind: 'thing', on: 'pickup', reason: 'what lay on the sand is in the hand from now on' },
  { rule: 'suddenly-gone', kind: 'hand', on: 'throw', reason: 'what was in the hand flies from now on' },
  { rule: 'suddenly-there', kind: 'thing', on: 'throw', reason: 'what was in the hand flies from now on' },
  { rule: 'suddenly-gone', kind: 'hand', on: 'drop', reason: 'what falls out of a hand is a thing of its own from now on' },
  { rule: 'suddenly-there', kind: 'thing', on: 'drop', reason: 'what falls out of a hand is a thing of its own from now on' },
  { rule: 'suddenly-there', kind: 'thing', on: 'stoneLands', reason: 'until it lands it is drawn as something that comes down' },
  { rule: 'suddenly-there', kind: 'thing', on: 'box', within: 1, reason: 'hatches.ts draws it until the hatch is shut again' },
];
/** docs/architecture.md: nothing of a body jumps, "except in the blow of a strike" */
const BLOWS: readonly Exception[] = [
  { rule: 'jump', kind: 'hand', on: 'swing', within: 0.12, most: 1.15, mostTurn: 135, reason: 'the blow itself: the weapon is at the other side within two or three steps' },
];
/** Real faults that were there when this check was made, each with limits just above what is really there. Whoever repairs one takes its lines out, the check asks for it then. */
const JERKS = 'known fault: whom a blow will meet is foreseen from the time of the step and not from that of the picture (foreseen() in fighter/aim.ts), so the arm goes there in jerks';
const DITHERS = 'known fault: a bot changes its mind every few steps, and its body shakes with it';
const LUNGES = 'known fault: when a blow meets somebody who was not foreseen, the whole body is up to half a metre further within two steps';
const FALLS = 'known fault: behind() in src/landing.ts gives what falls the same pose for before and now, so it goes down in steps';
const SLOWLY = 'known fault: in the slow motion after the last kill a head turns back a little with every step. Where that comes from is not found yet';
const KNOWN: readonly Exception[] = [
  { rule: 'back-and-forth', kind: 'hand', on: 'winds up', before: 0.2, within: 0.35, most: 0.045, mostTurn: 3.6, reason: JERKS },
  { rule: 'back-and-forth', kind: 'head', on: 'winds up', within: 0.35, most: 0.022, mostTurn: 0.6, reason: JERKS },
  { rule: 'back-and-forth', kind: 'hand', on: 'dithers', before: 0.35, within: 0.35, most: 0.03, mostTurn: 3.2, reason: DITHERS },
  { rule: 'back-and-forth', kind: 'head', on: 'dithers', before: 0.35, within: 0.35, most: 0.025, reason: DITHERS },
  { rule: 'back-and-forth', kind: 'chest', on: 'dithers', before: 0.35, within: 0.35, most: 0.015, reason: DITHERS },
  { rule: 'jump', kind: 'head', on: 'swing', within: 0.12, most: 0.56, mostTurn: 49, reason: LUNGES },
  { rule: 'jump', kind: 'chest', on: 'swing', within: 0.12, most: 0.34, reason: LUNGES },
  { rule: 'back-and-forth', kind: 'thing', on: 'falls', within: 0.5, most: 0.035, reason: FALLS },
  { rule: 'back-and-forth', id: 'head 2', play: 'two people', on: 'last kill', within: 1.5, mostTurn: 0.4, reason: SLOWLY },
];

const subject: Subject<Said> = {
  name: 'morituri',
  step: 1000 * numbers.STEP,
  begin,
  plays: { 'eight bots': eight as unknown as Recording<Said>, 'two people': two as unknown as Recording<Said> },
  // A hand in a blow is quicker than anything else of a body. Half of a head may be beyond an open edge: the other half is seen on the other side
  kinds: { head: { back: 0.0025, backTurn: 0.25, outside: 0.01 }, chest: {}, hand: { back: 0.005, jump: 0.15 }, thing: {} },
  counts: { pieces: 60 },
  exceptions: [...HANDED_ON, ...BLOWS, ...KNOWN],
};
export default subject;

/** Makes tests/plays/ anew, `node tools/check.mjs --record`: only when the inputs or the state have another form, otherwise it stays what it was */
export async function recorded(version: string): Promise<Record<string, Recording<Said>>> {
  // Not somebody who plays well, but somebody who does everything: walks, strikes, holds, throws, rolls and jumps
  const chance = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
  const input = (step: number): Said | undefined => {
    if (step % 12) return undefined;
    const n = step / 12, way = Math.floor(chance(n) * 8) * (Math.PI / 4), does = Math.floor(chance(n + 0.5) * 8);
    return [`p${n % 2}`, does === 7 ? NOTHING : pack({ ...emptyInput(), moveX: Math.cos(way), moveY: Math.sin(way), hand: [does === 1, does === 2 || does === 3], throw: [does === 4, false], roll: does === 5, jump: does === 6 })];
  };
  const bots = { seed: 1, steps: 1200, version, setup: { people: 0, bots: 8, arenas: ['sands'], rounds: 2 } satisfies Setup };
  return { 'eight-bots': await record(subject, bots), 'two-people': await record(subject, { ...bots, seed: 5, steps: 1800, setup: { people: 2, bots: 2, arenas: ['cross'], rounds: 3 } satisfies Setup, input }) };
}
