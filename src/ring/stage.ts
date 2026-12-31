/**
 * The ring: the real rules, but nobody can lose and nothing ends by itself. Three stand there and do nothing, one bare, one behind a round shield
 * and one behind a large one. Whoever dies is there again after two seconds. Only for one screen, so it may change the world between two steps.
 */
import { Local } from '../net/local';
import { pack, type Shown, type Source } from '../net/stage';
import { emptyInput, leave, numbers, wrapDelta, type Fighter, type GameEvent, type Input, type Person, type WeaponKind, type World } from '../sim';

export const NAMES = ['player', 'bare', 'round', 'large'] as const;
type Holds = [WeaponKind | null, WeaponKind | null];
/** What the player can take, in this order */
export const ARMS = { both: ['roundShield', 'sword'], sword: [null, 'sword'], axe: [null, 'axe'], greatsword: ['greatsword', 'greatsword'] } as const satisfies Record<string, Readonly<Holds>>;
export type Arms = keyof typeof ARMS;
export const ARMS_NAMES = Object.keys(ARMS) as Arms[];

export const PLAYER = 'player';
/** Where they stand, as a share of the arena: free of the list at the left, the bar at the top and the thumbs at the bottom */
const PLACES: readonly { id: string; color: string; holds: Holds; x: number; y: number }[] = [
  { id: PLAYER, color: '#e0503a', holds: [...ARMS.both], x: 0.58, y: 0.7 },
  { id: 'bare', color: '#e8c13c', holds: [null, null], x: 0.4, y: 0.36 },
  { id: 'round', color: '#4aa3d8', holds: ['roundShield', null], x: 0.58, y: 0.3 },
  { id: 'large', color: '#6fb84f', holds: ['largeShield', null], x: 0.76, y: 0.36 },
];
/** Seconds: until somebody stands there again, until they have their shield again, until the player has a weapon again that lies somewhere */
const AGAIN = { dead: 2, shield: 1.5, weapon: 5 };
/** Metres: whoever was pushed away further than that goes back */
const AWAY = 0.5;
/** Nothing of a round belongs here */
const NOT_HERE = new Set<GameEvent['type']>(['twoLeft', 'box']);

export class RingStage implements Source {
  turned = (): void => {};
  arms: Arms = 'both';
  /** Somebody wants to hear the end of a round. The next one begins by itself. */
  ending = false;
  private readonly local = new Local();
  private round = -1;
  /** How everybody was at the beginning, as text */
  private fresh: string[] = [];
  /** Seconds without what they should have in their hands */
  private readonly without = new Map<number, number>();

  constructor(seed: number) {
    this.local.turned = () => { this.tend(); this.turned(); };
    const people: Person[] = PLACES.map(({ id, color }) => ({ id, name: '', color, bot: false }));
    this.local.act({ t: 'start', match: { goal: { kind: 'first', rounds: 1e6 }, arenas: ['sands'], seed }, people, grade: 'easy' });
  }
  get sure(): Source['sure'] { return this.local.sure; }
  shown(): Shown | null { return this.local.shown(); }
  happened(): GameEvent[] { return this.local.happened().filter((e) => !NOT_HERE.has(e.type) && (e.type !== 'roundOver' || this.ending)); }

  pass(seconds: number, input: () => Input): void { this.local.pass(seconds * numbers.STEPS_PER_SECOND, () => this.inputs(input())); }
  /** By hand, for tests */
  step(count: number, input: Input): void { for (let i = 0; i < count; i++) this.local.step(1, this.inputs(input)); }

  take(arms: Arms): void {
    this.arms = arms;
    const { world } = this.sure;
    if (world?.phase === 'fight') this.arm(world);
  }
  /** Everybody else falls, and the player has won */
  end(): void {
    const { world } = this.sure;
    if (!world || world.phase !== 'fight' || this.ending) return;
    this.ending = true;
    for (const { id } of PLACES) if (id !== PLAYER) leave(world, id);
  }

  private inputs(mine: Input): Record<string, number> {
    const { world } = this.sure, out: Record<string, number> = { [PLAYER]: pack(mine) };
    for (const [i, { id, holds }] of PLACES.entries()) if (id !== PLAYER && world) out[id] = pack(this.stands(world, world.fighters[i]!, i, !!holds[0]));
    return out;
  }
  /** Looks at the player, holds the shield towards them, and goes back to its place */
  private stands(world: World, f: Fighter, i: number, block: boolean): Input {
    const player = world.fighters[0]!, [lx, ly] = wrapDelta(world, player.x - f.x, player.y - f.y), look = Math.hypot(lx, ly) || 1;
    const at = this.placeOf(world, i), [mx, my] = wrapDelta(world, at.x - f.x, at.y - f.y), far = Math.hypot(mx, my), goes = far > AWAY ? 1 / far : 0;
    return { ...emptyInput(), lookX: lx / look, lookY: ly / look, moveX: mx * goes, moveY: my * goes, block };
  }
  private placeOf({ arena }: World, i: number): { x: number; y: number } { const { x, y } = PLACES[i]!; return { x: x * arena.width, y: y * arena.height }; }

  /** After every tick */
  private tend(): void {
    const { sure } = this, { world } = sure;
    if (!world) return;
    if (sure.round !== this.round) { this.round = sure.round; this.begin(world); return; }
    // Neither boxes nor spears, and the edge stays open
    Object.assign(world, { boxes: [], nextBox: Infinity, nextSpear: Infinity, quiet: 0 });
    if (this.ending) return;
    if (world.phase === 'over') {
      // All three lie there at the same moment: that is not the end here
      Object.assign(world, { phase: 'fight', winner: -1 });
      sure.over = 0;
    }
    world.fighters[0]!.safe = 2 * numbers.STEP;
    for (const [i, f] of world.fighters.entries()) {
      if (f.state === 'dead' && f.time >= AGAIN.dead) { this.again(world, i); continue; }
      this.keeps(world, f, i);
    }
  }
  private begin(world: World): void {
    this.ending = false;
    this.without.clear();
    for (const [i, f] of world.fighters.entries()) {
      Object.assign(f, this.placeOf(world, i), { holds: i ? [...PLACES[i]!.holds] : [...ARMS[this.arms]], angle: i ? Math.PI / 2 : -Math.PI / 2 });
      // Whoever has held the shield up for long never blocks perfectly
      Object.assign(f.before, { block: i > 0 });
    }
    this.fresh = world.fighters.map((f) => JSON.stringify({ ...f, state: 'free' }));
    // Nobody waits until they have come up
    world.time = numbers.RISE;
  }
  private again(world: World, i: number): void {
    Object.assign(world.fighters[i]!, JSON.parse(this.fresh[i]!));
    for (const t of world.things) if (t.into === i) t.into = -1;
    world.things = world.things.filter((t) => t.mode === 'air' || !t.kind.endsWith('Shield'));
  }
  /** What was torn or thrown out of a hand comes back into it */
  private keeps(world: World, f: Fighter, i: number): void {
    const should: Readonly<Holds> = i ? PLACES[i]!.holds : ARMS[this.arms], main = i ? 0 : 1;
    if (!should[main] || f.holds[main] || f.state === 'dead') { this.without.delete(i); return; }
    const since = (this.without.get(i) ?? 0) + numbers.STEP;
    this.without.set(i, since);
    if (since < (i ? AGAIN.shield : AGAIN.weapon) || f.state !== 'free') return;
    if (i) f.holds = [...should]; else this.arm(world);
  }
  private arm(world: World): void {
    const f = world.fighters[0]!;
    if (['strike', 'throw', 'raise'].includes(f.state)) Object.assign(f, { state: 'free', time: 0, phase: null });
    f.holds = [...ARMS[this.arms]];
    f.hand = 1;
    world.things = [];
  }
}
