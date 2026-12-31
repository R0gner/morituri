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
import { emptyInput, numbers, shapeOf, WEAPON_KINDS, type Frame, type GameEvent, type Grade, type Input, type MatchOptions, type Person, type Thing, type WeaponKind } from '../../src/sim';
import { createView } from '../../src/view';
import { Figure } from '../../src/view/fighter/figure';
import { Pen } from '../../src/view/pen';
import { Things } from '../../src/view/things';
import eight from '../../tests/plays/eight-bots.json';
import caught from '../../tests/plays/catch.json';
import narrow from '../../tests/plays/narrow.json';
import last from '../../tests/plays/last-kill.json';
import second from '../../tests/plays/second.json';
import two from '../../tests/plays/two-people.json';
import wide from '../../tests/plays/wide.json';
import worst from '../../tests/plays/worst.json';
import { browser, place, sameChance } from './pretended';

/** What a device says: who, and what they hold from now on, as `pack()` makes it */
export type Said = readonly [person: string, input: number];
/** window: how large the page is, if it is not 1920 x 1080. Then the arena has its shape. */
export interface Setup { people: number; bots: number; arenas: string[]; rounds: number; grade?: Grade; window?: [width: number, height: number] }

const at = new Vector3(), turn = new Quaternion(), size = new Vector3();
const drawn = (id: string, kind: string, large: number, matrix: Readonly<Matrix4>): Drawn => { matrix.decompose(at, turn, size); return { id, kind, at: at.toArray(), size: large, turn: turn.toArray() }; };
/** A round shaft turns in the hand as the arm wants, and in a body as that does, and nobody sees it: of its turn only where it points counts */
const points = new Vector3(), pointed = new Vector3(), way = new Quaternion();
/** Another weapon in the same hand is another thing: they are swapped. Also one of the same sort, taken up right after the first one was thrown. */
const OTHER = ' other';
const body = (n: number): string[] => [`head ${n}`, `chest ${n}`, ...WEAPON_KINDS.flatMap((kind) => ['left', 'right'].flatMap((side) => ['', OTHER].map((other) => `${side} hand ${n} ${kind}${other}`)))];
/** The things an event is about. What is taken or falls has no id in the event: it is one of this kind that is new or not there any more. */
function told(e: GameEvent, changed: ReadonlyMap<string, string>): Happened {
  const all = e as Partial<Record<'who' | 'by' | 'a' | 'b' | 'on' | 'thing', number> & { kind: string }>, who = e.type === 'roundOver' ? [0, 1, 2, 3, 4, 5, 6, 7] : [all.who, all.by, all.a, all.b, all.on].filter((n) => n !== undefined);
  const same = Array.from(changed).filter(([, kind]) => kind === all.kind).map(([id]) => id);
  return { name: e.type, of: [...who.flatMap(body), ...same, ...(all.thing === undefined ? [] : [`thing ${all.thing}`])] };
}

const LIES = new Set(['down', 'dead', 'missed', 'pinned']);
/** Looks at the picture while it is made: the places are only there then */
class Lens {
  things: Drawn[] = [];
  private pieces = 0;
  private frame: Frame | null = null;
  private begun = false;                            // a new round since the last picture
  private lay = new Map<string, string>();          // what there was in the last picture, and of which kind
  private readonly undo: (() => void)[] = [];
  private view: Awaited<ReturnType<typeof createView>> | null = null;

  /** seed: of the round. Everybody breathes in a row of their own: otherwise one mesh more anywhere in the picture, which takes a number of chance as well, would make other findings. */
  constructor(seed: number) {
    const lens = this, breathes = new WeakSet<Figure>(), show = Figure.prototype.show;
    Figure.prototype.show = function (f, ...rest) {
      if (!breathes.has(this)) { breathes.add(this); (this as unknown as { breath: number }).breath = 6 * chance(seed + f.id / 8 + 0.3); }
      show.call(this, f, ...rest);
    };
    this.undo.push(() => { Figure.prototype.show = show; });
    this.behind(Figure.prototype, 'show', function (this: Figure, [f]) {
      const { id, holds: [left, right] } = f;
      lens.things.push(drawn(`head ${id}`, 'head', 0.3, this.head), { id: `chest ${id}`, kind: 'chest', at: this.chest.toArray(), size: 0.4 });
      lens.inHand(`left hand ${id}`, left, this.hands[0]);
      lens.inHand(`right hand ${id}`, right, this.hands[1]);
    });
    const thing = function (this: object, [t]: [Thing]): void { const it = lens.shaft(drawn(`thing ${t.id}`, 'thing', 0.8, (this as { matrix: Matrix4 }).matrix), t.kind); lens.things.push({ ...it, size: 0.8 * size.x }); };
    this.behind(Things.prototype as unknown as { solid(t: Thing): void }, 'solid', thing);
    this.behind(Pen.prototype, 'draw', () => { lens.pieces++; });
  }
  private readonly shafts = new Map<string, Quaternion>();
  private readonly held = new Map<string, { kind: WeaponKind | null; other: boolean }>();
  private inHand(hand: string, kind: WeaponKind | null, matrix: Readonly<Matrix4>): void {
    const last = this.held.get(hand), other = !!last?.other !== (!!kind && last?.kind !== kind);
    this.held.set(hand, { kind, other });
    if (kind) this.things.push(this.shaft(drawn(`${hand} ${kind}${other ? OTHER : ''}`, 'hand', 0.2, matrix), kind));
  }
  /** Right after drawn(), whose `turn` it needs */
  private shaft(it: Drawn, kind: WeaponKind): Drawn {
    const { id } = it, last = this.shafts.get(id);
    if (kind !== 'spear' && kind !== 'longSpear') return it;
    if (!last) { this.shafts.set(id, turn.clone()); return it; }
    way.setFromUnitVectors(pointed.set(0, 1, 0).applyQuaternion(last), points.set(0, 1, 0).applyQuaternion(turn));
    return { ...it, turn: last.premultiply(way).normalize().toArray() };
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
    // Nobody is outside while they fight. For the last kill the camera goes down to two of them. Whoever lies across an open edge lies on both sides of the picture, and the head is seen on the other one.
    const stands = new Set(world.fighters.filter((f) => !LIES.has(f.state)).map((f) => `head ${f.id}`));
    if (world.phase === 'fight') this.things = things.map((t) => { if (!stands.has(t.id)) return t; const { x, y } = view.spot(t.at[0]! + width / 2, t.at[2]! + height / 2, t.at[1]); return { ...t, screen: [x / place.clientWidth, y / place.clientHeight] }; });
    this.begun = false;
    const was = this.lay, now = this.lay = new Map(world.things.map((t) => [`thing ${t.id}`, t.kind])), changed = new Map([...was, ...now].filter(([id]) => !was.has(id) || !now.has(id)));
    return { things: this.things, events: events.map((e) => told(e, changed)), counts: { pieces: this.pieces }, cut, around: [width, 0, height] };
  }
  close(): void { for (const back of this.undo.splice(0)) back(); }
}

/** Nothing depends on this number: the limits below were tried with 1 to 25 */
const CHANCE = 1;
async function begin({ seed, setup, pictures }: Start): Promise<Play<Said>> {
  const { people, bots, arenas, rounds, grade, window } = setup as Setup, held = new Map<string, Input>();
  const [clientWidth, clientHeight] = window ?? [1920, 1080];
  Object.assign(place, { clientWidth, clientHeight });
  if (pictures) browser();
  const back = pictures ? sameChance(CHANCE) : () => {};
  const lens = pictures ? new Lens(seed) : null, game = new Game({ parts: lens ? await lens.parts() : [], read: () => held, ...(window && { shape: () => shapeOf(...window) }) });
  const all: Person[] = Array.from({ length: people + bots }, (_, i) => ({ id: `p${i}`, name: `p${i}`, color: '#d8402f', bot: i >= people }));
  for (const p of all) if (!p.bot) held.set(p.id, emptyInput());
  game.start({ goal: { kind: 'first', rounds }, arenas, seed } satisfies Omit<MatchOptions, 'people'>, all, grade);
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
  { rule: 'suddenly-there', kind: 'hand', on: 'catch', reason: 'what flew is in the hand from now on' },
  { rule: 'suddenly-gone', kind: 'thing', on: 'catch', reason: 'what flew is in the hand from now on' },
  { rule: 'suddenly-gone', kind: 'hand', on: 'throw', reason: 'what was in the hand flies from now on' },
  { rule: 'suddenly-there', kind: 'thing', on: 'throw', reason: 'what was in the hand flies from now on' },
  { rule: 'suddenly-gone', kind: 'hand', on: 'drop', reason: 'what falls out of a hand is a thing of its own from now on' },
  { rule: 'suddenly-there', kind: 'thing', on: 'drop', reason: 'what falls out of a hand is a thing of its own from now on' },
  { rule: 'suddenly-there', kind: 'thing', on: 'stoneLands', reason: 'until it lands it is drawn as something that comes down' },
  { rule: 'suddenly-there', kind: 'thing', on: 'box', reason: 'on the lift it is not a thing of the rules yet, tests/unit/view/hatches.test.ts looks that it goes on where it was' },
];
/** docs/architecture.md: nothing of a body jumps, "except in the blow of a strike" */
const BLOWS: readonly Exception[] = [
  { rule: 'jump', kind: 'hand', on: 'swing', within: 0.12, most: 1.15, mostTurn: 135, reason: 'the blow itself: the weapon is at the other side within two or three steps' },
];

/** Time is eight times slower at once from the last kill on, `LAST_KILL`: whoever is in the middle of a blow has been quick until then. It is told when the weapon is there, half a second later. */
const LAST = ['head', 'chest'].map((kind): Exception => ({ rule: 'jump', kind, on: 'roundOver', before: 0.6, within: 0, most: 0.35, reason: 'the last kill: whoever strikes is quick until time goes slowly' }));

const subject: Subject<Said> = {
  name: 'morituri',
  step: 1000 * numbers.STEP,
  begin,
  plays: { 'eight bots': eight, 'two people': two, narrow, wide, worst, second, 'last kill': last, catch: caught } as unknown as Record<string, Recording<Said>>,
  // A hand in a blow is quicker than anything else of a body. Half of a head may be beyond an open edge: the other half is seen on the other side
  kinds: { head: { back: 0.0025, backTurn: 0.25, outside: 0.01 }, chest: {}, hand: { back: 0.005, jump: 0.15 }, thing: {} },
  // The most there can be: nine hatches of three parts, eight that open at once with shaft, platform, weapon, four ropes and the sand that falls, eight helmets and eight shields.
  // All of one shape are drawn at once, so this is not the number of drawings
  counts: { pieces: 235 },
  exceptions: [...HANDED_ON, ...BLOWS, ...LAST],
};
export default subject;

const chance = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
/** Not somebody who plays well, but somebody who does everything: walks, strikes, holds, throws, rolls and jumps. So many of them take turns. */
export const everything = (people: number, row = 0) => (step: number): Said | undefined => {
  if (step % 12) return undefined;
  const n = step / 12, way = Math.floor(chance(n + row) * 8) * (Math.PI / 4), does = Math.floor(chance(n + row + 0.5) * 8);
  return [`p${n % people}`, does === 7 ? NOTHING : pack({ ...emptyInput(), moveX: Math.cos(way), moveY: Math.sin(way), strike: does === 1 || does === 2, take: does === 3, throw: does === 4, roll: does === 5, jump: does === 6, block: does === 0 })];
};
const PEOPLE = [8, 4, 2], GRADES: readonly Grade[] = ['middle', 'hard', 'easy'], ARENAS = ['sands', 'cross', 'pit', 'gates', 'columns', 'passage'];
/** The round a row of chance makes, for `npm run rounds`: in every fourth one there is a person */
export function chosen(row: number): { seed: number; setup: Setup; input: (step: number) => Said | undefined } {
  const all = PEOPLE[row % 3]!, people = row % 4 ? 0 : 1;
  return { seed: row, setup: { people, bots: all - people, arenas: [ARENAS[row % 6]!], rounds: 9, grade: GRADES[Math.floor(row / 3) % 3]! }, input: everything(1, row) };
}
/** Makes tests/plays/ anew, `node tools/check.mjs --record`: only when the inputs or the state have another form, otherwise it stays what it was */
export async function recorded(version: string): Promise<Record<string, Recording<Said>>> {
  const bots = { seed: 8, steps: 1200, version, setup: { people: 0, bots: 8, arenas: ['sands'], rounds: 2 } satisfies Setup };
  return { 'eight-bots': await record(subject, bots), 'two-people': await record(subject, { ...bots, seed: 13, steps: 1800, setup: { people: 2, bots: 2, arenas: ['cross'], rounds: 3 } satisfies Setup, input: everything(2) }),
    // The arena in the shape of a window of 4:3 and of 21:9. They look for what goes wrong at the edges and with the size. In many other rounds
    // hands and heads jump, at 16:9 just as often as here (about 5 findings in 1200 steps of eight bots): that is up to the figures.
    narrow: await record(subject, { ...bots, seed: 413, setup: { people: 0, bots: 4, arenas: ['cross'], rounds: 2, window: [1440, 1080] } satisfies Setup }),
    wide: await record(subject, { ...bots, seed: 103, setup: { people: 0, bots: 4, arenas: ['gates'], rounds: 2, window: [2560, 1080] } satisfies Setup }),
    // Out of `npm run rounds`. The first two had the most to see before that was repaired: weapons that meet, axes that tremble, punches, somebody struck.
    // In the other two time goes slowly for the last kill in the middle of a blow, and somebody catches a weapon.
    ...Object.fromEntries(await Promise.all(([['worst', 13, 870], ['second', 57, 1000], ['last-kill', 11, 1200], ['catch', 5, 760]] as const).map(async ([name, row, steps]) => {
      const { seed, setup, input } = chosen(row);
      return [name, await record(subject, { seed, steps, version, setup, ...(setup.people && { input }) })] as const;
    }))) };
}
