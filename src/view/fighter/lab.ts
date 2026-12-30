/** Every movement with a slider, from above and from the side. Played with the real rules, so the times are those of the game. */
import { Color, Group, SphereGeometry, Vector3, type Matrix4, type Scene as Stage, type SkinnedMesh } from 'three/webgpu';
import type { LabItem, Shown } from '../../labitem';
import { Landing } from '../../landing';
import { createWorld, emptyInput, midway, numbers, remember, restOf, stepWorld, strikeOf, type Arena, type Fighter, type FighterState, type GameEvent, type Input, type WeaponKind, type World } from '../../sim';
import { clothOf } from '../colors';
import { onStage, type Moving } from '../labstage';
import { modelOf, shape } from '../models';
import { Pen } from '../pen';
import { Quads } from '../quads';
import { slotOf, Things } from '../things';
import { isShield, SHAPES } from '../things/kinds';
import { JOY, waysWith, type Way } from './moves/winning';
import { createFighter, meetingOf, type Figure } from './index';

const ARENA: Arena = { id: 'lab', width: 12, height: 12, walls: [], columns: [], places: [{ x: 6, y: 6 }, { x: 6, y: 4.9 }, { x: 1, y: 11 }], boxes: [] };
/** Of the second one: never that of the first */
const OTHERS = ['#2f6fd8', '#d8402f'];
/** What hits, and the rest of the way */
const HITS = new Color('#ffd23c'), WAY = new Color('#bfe4ff'), OUTLINE = new Color('#ffffff');

type Buttons = Partial<Input>;
export interface Demo {
  holds?: readonly [WeaponKind | null, WeaponKind | null];
  /** What is pressed at this time */
  press?(time: number, f: Fighter): Buttons;
  other?(time: number): Buttons;                    // what the second one does
  /** Before the first step, and before each of the others */
  begin?(world: World): void;
  each?(world: World, time: number): void;
  wins?: Way | 'joy';
  two?: boolean;                                    // somebody else is there
  three?: boolean;                                  // and one more far away, so that the round goes on
  follow?: boolean;                                 // whoever walks stays in the middle of the picture
}

export function worldOf(demo: Demo): World {
  const world = createWorld({ arena: ARENA, people: ['a', 'b', 'c'].slice(0, demo.three ? 3 : demo.two ? 2 : 1), seed: 1 }), [me, other] = world.fighters;
  world.phase = 'fight';
  world.nextBox = world.nextSpear = Infinity;
  world.fighters.forEach((f, i) => { f.state = 'free'; f.angle = -Math.PI / 2; f.x = i > 1 ? 1 : 6; f.y = i > 1 ? 11 : 6 - i * 1.1; });
  me!.holds = [...(demo.holds ?? [null, null])];
  if (other) other.angle = Math.PI / 2;
  demo.begin?.(world);
  return world;
}
export function step(demo: Demo, world: World): void {
  const now = world.step * numbers.STEP;
  demo.each?.(world, now);
  stepWorld(world, world.fighters.map((f, i) => ({ ...emptyInput(), ...(i ? demo.other?.(now) : demo.press?.(now, f)) })));
}

class Played implements Moving {
  readonly object = new Group();
  private readonly pen = new Pen(this.object as unknown as Stage);
  private readonly ground = new Quads({ most: 400, order: 1 });
  private readonly air = new Quads({ most: 4000, order: 3 });
  private readonly things = new Things(this.object);
  private world!: World;
  private before!: ReturnType<typeof remember>;
  private figures: Figure[] = [];
  /** For the next time it begins: their bodies are made at the side and would be missing in the first picture */
  private next: Figure[] = [];
  /** Which second was drawn last. Only what has passed since then may move, as in the game, however many pictures there are. */
  private drawn = 0;
  private readonly landing = new Landing();
  private readonly colors: readonly string[];
  /** Where the blade of the first one was in their last strike, from its lower end to the point */
  private way: { from: Vector3; to: Vector3; hits: boolean; now: number; time: number }[] = [];

  constructor(private readonly demo: Demo, private readonly shown: Shown) {
    this.colors = [shown.color, OTHERS.find((c) => c !== shown.color)!];
    this.object.add(this.ground.mesh, this.air.mesh);
    this.again();
  }
  private again(): void {
    this.world = worldOf(this.demo);
    this.before = remember(this.world);
    this.landing.clear();
    this.things.begin(this.world, this.world.fighters.map((f, i) => ({ id: f.person, name: f.person, color: this.colors[i]!, bot: false })));
    for (const f of this.figures) { this.object.remove(f.object); forget(f); }
    const more = (): Figure[] => this.world.fighters.map((_, i) => createFighter(this.cloth(i)));
    this.figures = this.next.length ? this.next : more();
    this.next = more();
    this.drawn = 0;
    this.way = [];
    for (const f of this.figures) this.object.add(f.object);
  }
  private cloth(i: number): Color { return clothOf(new Color(this.colors[i])); }
  readonly at = (time: number): void => {
    const steps = Math.max(1, Math.ceil(time / numbers.STEP));
    if (steps < this.world.step) this.again();
    do {
      const { world, demo } = this, plays = world.step < steps;
      if (plays) {
        this.before = remember(world);
        step(demo, world);
      }
      this.draw(plays ? world.events : [], world.step < steps ? 1 : 1 - (steps - time / numbers.STEP));
    } while (this.world.step < steps);
  };
  readonly close = (): void => { for (const f of [...this.figures, ...this.next]) forget(f); };
  private draw(events: readonly GameEvent[], blend: number): void {
    const frame = this.landing.next({ world: this.world, before: this.before, blend: Math.min(1, Math.max(0, blend)), slow: 1, seconds: numbers.STEP, events }), { world, before, meets = new Map() } = frame, { pen } = this, now = Math.max(0, world.step - 1 + blend) * numbers.STEP, seconds = Math.max(0, now - this.drawn), mix = (a: number, b: number): number => a + (b - a) * blend;
    this.drawn = Math.max(now, this.drawn);
    pen.begin();
    this.ground.begin();
    this.air.begin();
    pen.copies = [[0, 0]];
    const { helmet } = this.shown, first = world.fighters[0]!, was = before.fighters[0] ?? first, middle = this.demo.follow ? { x: mix(was.x, first.x), y: mix(was.y, first.y) } : { x: 6, y: 6 };
    const seen = world.fighters.map((f, i) => midway(ARENA, before.fighters[i], f, blend));
    world.fighters.forEach((f, i) => {
      const color = this.cloth(i), b = before.fighters[i] ?? f, figure = this.figures[i]!, turned = Math.atan2(Math.sin(f.angle - b.angle), Math.cos(f.angle - b.angle));
      figure.show(seen[i]!, { x: mix(b.x, f.x) - 6, z: mix(b.y, f.y) - 6, turn: -(b.angle + turned * blend) - Math.PI / 2, rise: 0 }, seconds, restOf(frame), { wins: this.demo.wins && !i ? { way: this.demo.wins, since: world.step * numbers.STEP } : null, other: this.figures[f.other], thrown: world.things.some((t) => t.into === i), enemy: enemyOf(seen, i), meets: meetingOf(ARENA, meets, seen, i, seen[i]!, restOf(frame)) });
      if (this.demo.follow) toMiddle(figure, middle.x - 6, middle.y - 6);
      if (helmet) pen.draw(modelOf(helmet, () => shape([new SphereGeometry(0.17, 12, 8), 'bronze'])), figure.head, color, figure.crest);
      f.holds.forEach((kind, side) => { if (kind && !(side === 0 && f.holds[1] === kind && WHOLE.has(kind))) pen.draw(slotOf(kind), figure.hands[side as 0 | 1], color); });
      const x = mix(b.x, f.x) - middle.x, z = mix(b.y, f.y) - middle.y;
      if (!i) this.follow(f, figure, now);
      if (!this.shown.path) return;
      // The body as the rules see it: a strike counts when it touches this ring
      if (i) this.ground.flat('thin', x, 0.03, z, RING, RING, 0, OUTLINE, 0.9);
      if (!i && f.state === 'strike') this.counts(f, x, z, b.angle + turned * blend);
    });
    // What has been thrown
    if (!this.demo.follow) this.things.show(frame, { pen, ground: this.ground, air: this.air }, this.figures);
    if (this.shown.path) this.path();
    pen.end();
    this.ground.end();
    this.air.end();
  }
  /** Remembered also while it is not shown: whoever stops first and then wants to see it sees all of it */
  private follow(f: Fighter, { hands }: Figure, now: number): void {
    const last = this.way[this.way.length - 1];
    if (f.state !== 'strike' || (last && now - last.now < FINE)) return;
    if (last && f.time < last.time) this.way = [];
    const kind = f.holds[f.hand], hand: Matrix4 = hands[kind && WHOLE.has(kind) ? 1 : f.hand], [low, high] = bladeOf(kind);
    this.way.push({ from: new Vector3(0, low, 0).applyMatrix4(hand), to: new Vector3(0, high, 0).applyMatrix4(hand), hits: f.phase === 'active', now, time: f.time });
  }
  private path(): void {
    this.way.forEach((at, i) => {
      const last = this.way[i - 1];
      if (last) this.air.strip(last.from, last.to, at.from, at.to, at.hits ? HITS : WAY, at.hits ? 0.35 : 0.04, at.hits ? 0.9 : 0.4);
    });
  }
  /** Reach and arc of the rules: an outline during the whole strike, filled while it hits */
  private counts(f: Fighter, x: number, z: number, angle: number): void {
    const { reach, arc } = strikeOf(f.holds[f.hand]), hits = f.phase === 'active', n = Math.ceil(arc / 0.1);
    const at = (far: number, i: number): Vector3 => { const a = angle - arc / 2 + (arc * i) / n; return new Vector3(x + Math.cos(a) * far, 0.025, z + Math.sin(a) * far); };
    for (let i = 0; i < n; i++) {
      if (hits) this.ground.strip(at(0, i), at(reach, i), at(0, i + 1), at(reach, i + 1), HITS, 0.5, 0.5);
      this.ground.strip(at(reach - 0.025, i), at(reach, i), at(reach - 0.025, i + 1), at(reach, i + 1), OUTLINE, 0.9, 0.9);
    }
    for (const side of [-1, 1]) {
      const a = angle + (side * arc) / 2, dx = -Math.sin(a) * 0.012, dz = Math.cos(a) * 0.012, end = at(reach, side < 0 ? 0 : n);
      this.ground.strip(new Vector3(x - dx, 0.025, z - dz), new Vector3(x + dx, 0.025, z + dz), new Vector3(end.x - dx, 0.025, end.z - dz), new Vector3(end.x + dx, 0.025, end.z + dz), OUTLINE, 0.9, 0.9);
    }
  }
}
/** Seconds between two places of the blade that are remembered */
const FINE = 1 / 250;
/** From where to where it is sharp, along the hand. A shield and a fist hit with all they are. */
function bladeOf(kind: WeaponKind | null): readonly [number, number] {
  if (!kind) return [-0.05, 0.05];
  const { blade, tip, pommel } = SHAPES[kind];
  return [isShield(kind) ? pommel : blade, tip];
}
/** So large is the picture of a ring that its line lies at the edge of a body */
const RING = (2 * numbers.RADIUS * 64) / 56;
const forget = ({ object }: Figure): void => object.traverse((o) => { const { geometry, skeleton } = o as SkinnedMesh; geometry?.dispose(); skeleton?.dispose(); });
/** Only for looking at it. In the game the bones say where in the arena somebody is. */
function toMiddle({ object, hands, head, crest }: Figure, x: number, z: number): void {
  const mesh = object.children[0] as SkinnedMesh | undefined;
  for (const m of [...(mesh?.skeleton.bones.map((b) => b.matrixWorld) ?? []), ...hands, head, crest]) { m.elements[12]! -= x; m.elements[14]! -= z; }
}
const enemyOf = (fighters: readonly Fighter[], i: number): number | null => { const f = fighters[i]!, o = fighters[1 - i]; return o ? -Math.atan2(o.y - f.y, o.x - f.x) - Math.PI / 2 : null; };
const WHOLE = new Set<WeaponKind>(['greatsword', 'halberd', 'longSpear']);
export interface Named { id: string; length: number; what: Demo }
const demo = (id: string, length: number, what: Demo): Named => ({ id, length, what });

const UP = -Math.PI / 2;
/** Once around the eight directions, always looking up the screen, and back in the middle after each */
const walkAround = (time: number): Buttons => {
  const i = Math.floor(time / 1.2), a = UP + (Math.floor(i / 2) * Math.PI) / 4 + (i % 2) * Math.PI;
  return i > 15 ? {} : { moveX: Math.cos(a), moveY: Math.sin(a), lookX: 0, lookY: -1 };
};
const HELD: readonly (readonly [string, WeaponKind | null, WeaponKind | null])[] = [
  ['fists', null, null], ['sword', null, 'sword'], ['spear', null, 'spear'], ['axe', null, 'axe'], ['stone', null, 'stone'], ['roundShield', 'roundShield', 'sword'], ['largeShield', 'largeShield', 'spear'],
  ['greatsword', 'greatsword', 'greatsword'], ['halberd', 'halberd', 'halberd'], ['longSpear', 'longSpear', 'longSpear'], ['swords', 'sword', 'sword'], ['left', 'sword', null],
];

/** The first one is pushed so, seen from them: 0 forward, 90 to the right */
const pushed = (degrees: number, speed: number, state: FighterState, lasts = 0): Demo['each'] => (world, time) => {
  const f = world.fighters[0]!, a = f.angle + (degrees * Math.PI) / 180;
  if (Math.round(time / numbers.STEP) !== 12) return;
  Object.assign(f, { state, lasts, time: 0, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed });
};
const SIDES = [['back', 180], ['face', 0], ['right', 90], ['left', -90]] as const;
/** The first one jumps on the second one, who fell so */
const pinned = (degrees: number, press: Demo['press'], holds?: Demo['holds']): Demo => ({
  two: true, holds, press, begin({ fighters: [f, o] }) { f!.y = 6 + numbers.JUMP.far; o!.y = 6; const a = o!.angle + (degrees * Math.PI) / 180; Object.assign(o!, { state: 'down', lasts: numbers.DOWN, vx: Math.cos(a) * 2, vy: Math.sin(a) * 2 }); },
});

/** The first one strikes at 0.3 s, the second one stands so far in front of them */
const meet = (id: string, right: WeaponKind | null, right2: WeaponKind | null, far = right ? 1.5 : 0.95, left: WeaponKind | null = null, other?: Demo['other']): Named => {
  const heavy = !!right && WHOLE.has(right);
  return demo(id, 1.8, { two: true, holds: heavy ? [right, right] : [left, right], other, press: (t) => ({ hand: [!!left && t > 0.3 && t < 0.34, !left && t > 0.3 && t < 0.34] }),
    begin({ fighters: [f, o] }) { f!.y = 6 + far / 2; o!.y = 6 - far / 2; o!.holds = [id.startsWith('block') ? 'roundShield' : null, right2]; o!.blocks = 1; o!.held = [1, 1]; } });
};

/** How far the rules let a strike reach, and somebody who stands there: straight ahead, at the side, near, or on the sand. The moment of the hit is at about 0.6 s. */
const REACHED = (['sword', 'axe', 'spear', 'greatsword', 'halberd', 'longSpear', 'stone', 'fists'] as const).flatMap((name) => {
  const kind = name === 'fists' ? null : name, { reach, arc } = strikeOf(kind), heavy = !!kind && WHOLE.has(kind), holds: Demo['holds'] = heavy ? [kind, kind] : [null, kind];
  const at = (id: string, far: number, angle: number, lies = false): Named => demo(`${id}-${name}`, 1.8, { two: true, holds, press: (t) => ({ lookY: -1, hand: [false, t > 0.3 && t < 0.34] }), begin({ fighters: [f, o] }) {
    f!.y = 6.8; o!.x = 6 + Math.sin(angle) * far; o!.y = 6.8 - Math.cos(angle) * far; o!.angle = Math.PI / 2 + angle;
    if (lies) Object.assign(o!, { state: 'down', lasts: 9, vy: -0.5 });
  } });
  return [at('far', reach + 0.3, 0), at('near', 0.85, 0), at('right', reach, arc / 2), at('left', reach, -arc / 2), at('lying', reach * 0.8, 0, true)];
});
/** So far away it kills: what turns has its blade in front again */
const KILLS_AT = { sword: 5.2, axe: 5.2, spear: 3.4, greatsword: 4.2, halberd: 4.2, longSpear: 3.4 } as const;
/** Thrown at somebody who looks that way, in eighths of a turn: 0 at the one who throws. three: in the middle of a round, else it is the last kill. */
export const thrownAt = (kind: keyof typeof KILLS_AT, way = 0, three = false, far: number = KILLS_AT[kind]): Named => demo(way || three ? `thrown-${way}-${three ? 'middle' : 'last'}-${kind}` : `thrown-${kind}`, 3.4, {
  two: true, three, holds: WHOLE.has(kind) ? [kind, kind] : [null, kind], press: (t) => ({ lookY: -1, throw: [false, t > 0.3 && t < 0.35] }),
  begin({ fighters: [f, o] }) { f!.y = 5.2 + far; o!.y = 5.2; o!.angle = Math.PI / 2 + (way * Math.PI) / 4; },
});
export const KILLERS = Object.keys(KILLS_AT) as (keyof typeof KILLS_AT)[];
/** All that something can do, one after the other: its whole row of strikes, then the throw */
const show = (name: string, left: WeaponKind | null, right: WeaponKind | null, strikes: number): Named => {
  const side = left && !right ? 0 : 1, kind = side ? right : left, { windup, active, recover } = strikeOf(kind), each = windup + active + recover, last = 0.4 + strikes * (each + 0.03), one = (on: boolean): [boolean, boolean] => (side ? [false, on] : [on, false]);
  return demo(`show-${name}`, last + 1, { holds: [left, right], begin({ fighters: [f] }) { f!.y = 6.6; }, press: (t) => ({ hand: one(t > 0.3 && t < last - each && (t - 0.3) % (each + 0.03) < 0.05), throw: one(!!kind && t > last && t < last + 0.05) }) });
};
/** Also played by tools/moves.ts, which looks for limbs and blades in the own body */
export const DEMOS: readonly Named[] = [
  show('fists', null, null, 3), show('sword', null, 'sword', 3), show('axe', null, 'axe', 2), show('spear', null, 'spear', 2), show('stone', null, 'stone', 1), show('roundShield', 'roundShield', null, 1), show('largeShield', 'largeShield', null, 1),
  ...(['greatsword', 'halberd', 'longSpear'] as const).map((kind) => show(kind, kind, kind, 2)),
  ...HELD.map(([name, left, right]) => demo(`roll-${name}`, 1.2, { holds: [left, right], follow: true, press: (t) => ({ moveY: -1, lookY: -1, roll: t > 0.2 && t < 0.25 }) })),
  demo('roll-sideways', 1.2, { holds: ['roundShield', 'sword'], follow: true, press: (t) => ({ moveX: t < 0.7 ? 1 : 0, lookY: -1, roll: t > 0.2 && t < 0.25 }) }),
  demo('roll-up', 2, { follow: true, press: (t) => ({ moveX: t < 1.3 ? 1 : 0, lookY: -1, roll: t > 0.8 && t < 0.85 }), each: pushed(180, numbers.PUSH.down, 'down', numbers.DOWN) }),
  ...SIDES.flatMap(([name, degrees]) => [
    demo(`stagger-${name}`, 1.2, { holds: ['roundShield', 'sword'], press: () => ({ lookY: -1 }), each: pushed(degrees, numbers.PUSH.clash, 'stagger', numbers.STAGGER.torn) }),
    demo(`fall-${name}`, 3.6, { follow: true, press: () => ({ lookY: -1 }), each: pushed(degrees, numbers.PUSH.down, 'down', numbers.DOWN) }),
    demo(`die-${name}`, 2, { follow: true, each: pushed(degrees, numbers.PUSH.dead, 'dead') }),
  ]),
  demo('pin-back', 4, pinned(180, (t) => ({ jump: t > 0.6 && t < 0.65, hand: [t > 1, t > 1] }))),
  demo('pin-face', 3, pinned(0, (t) => ({ jump: t > 0.6 && t < 0.65, hand: [false, t > 1 && t < 1.8], roll: t > 2.2 && t < 2.25 }))),
  ...(['sword', 'greatsword', 'halberd'] as const).map((kind) => demo(`pin-${kind}`, 2.4, pinned(180, (t) => ({ jump: t > 0.6 && t < 0.65, hand: [false, t > 1.2] }), [WHOLE.has(kind) ? kind : null, kind]))),
  // Nobody there: thrown forward, lying there, up again
  demo('miss', 2, { press: (t) => ({ jump: t > 0.4 && t < 0.45 }) }),
  ...(['sword', 'axe', 'spear', 'roundShield', 'largeShield', 'greatsword', 'halberd', 'longSpear'] as const).map((kind) => demo(`miss-${kind}`, 2, { holds: [WHOLE.has(kind) || kind === 'sword' ? kind : null, kind], press: (t) => ({ jump: t > 0.4 && t < 0.45 }) })),
  ...REACHED,
  ...KILLERS.map((kind) => thrownAt(kind)),
  // Two against each other: what meets, and how it is felt
  ...(['', 'sword', 'axe', 'greatsword', 'halberd'] as const).map((kind) => meet(`hit-${kind || 'fists'}`, kind || null, null)),
  meet('hit-spear', 'spear', null, 1.75),
  meet('hit-bash', null, null, 1.1, 'roundShield'),
  meet('clash', 'sword', 'sword', 1.5, null, (t) => ({ hand: [false, t > 0.3 && t < 0.34] })),
  meet('block', 'sword', null, 1.5, null, (t) => ({ block: t > 0.05 })),
  meet('block-axe', 'axe', null, 1.5, null, (t) => ({ block: t > 0.05 })),
  meet('block-perfect', 'sword', null, 1.5, null, (t) => ({ block: t > 0.44 })),
  meet('parry', 'sword', 'sword', 1.5, null, (t) => ({ block: t > 0.4 })),
  meet('fists-up', null, null, 0.95, null, (t) => ({ block: t > 0.05 })),
  demo('rising', 3, { begin: ({ fighters: [f] }) => { f!.state = 'rising'; }, each: ({ fighters: [f] }, t) => { if (t >= numbers.RISE && f!.state === 'rising') Object.assign(f!, { state: 'free', time: 0 }); } }),
  ...HELD.flatMap(([name, left, right]) => [...waysWith([left, right], true), 'joy' as const].map((way) => demo(`win-${way}-${name}`, way === 'joy' ? JOY : 5, { holds: [left, right], wins: way }))),
  ...HELD.map(([name, left, right]) => demo(`stand-${name}`, 3, { holds: [left, right] })),
  ...HELD.map(([name, left, right]) => demo(`walk-${name}`, 19.2, { holds: [left, right], press: walkAround, follow: true })),
  demo('look', 6, { two: true, holds: ['roundShield', 'sword'], press: () => ({ lookY: -1 }), begin({ fighters: [, o] }) { o!.x = 3.5; }, other: (t) => ({ moveX: t > 1 && t < 2.2 ? 1 : 0 }) }),
  demo('turn', 4, { holds: ['roundShield', 'sword'], press: (t) => ({ lookX: Math.cos(UP + Math.floor(t) * 2.2), lookY: Math.sin(UP + Math.floor(t) * 2.2) }) }),
  ...HELD.map(([name, left, right]) => demo(`strike-${name}`, 3, { holds: [left, right], press: (t) => ({ hand: [name === 'left' && t % 1.5 < 0.05, name !== 'left' && (t % 0.5 < 0.05) && t < 1.6] }) })),
  ...HELD.filter(([, , right]) => right).map(([name, left, right]) => demo(`throw-${name}`, 1.2, { holds: [left, right], press: (t) => ({ throw: [false, t > 0.18 && t < 0.24] }) })),
  ...HELD.filter(([, left]) => left !== 'roundShield' && left !== 'largeShield').map(([name, left, right]) => demo(`guard-${name}`, 4, { holds: [left, right], follow: true, press: (t) => ({ block: t > 0.3 && t < 3.6, moveX: t > 1.2 && t < 2.2 ? 1 : 0, moveY: t > 2.2 && t < 3.2 ? -1 : 0, lookY: -1 }) })),
  ...(['roundShield', 'largeShield'] as const).flatMap((kind) => [
    demo(`raise-${kind}`, 4, { holds: [kind, 'sword'], follow: true, press: (t) => ({ block: t > 0.3 && t < 3.6, moveX: t > 1.2 && t < 2.2 ? 1 : 0, moveY: t > 2.2 && t < 3.2 ? -1 : 0, lookY: -1 }) }),
    demo(`bash-${kind}`, 1.2, { holds: [kind, 'sword'], press: (t) => ({ hand: [t > 0.2 && t < 0.24, false] }) }),
    demo(`throw-${kind}-left`, 1.2, { holds: [kind, 'sword'], press: (t) => ({ throw: [t > 0.18 && t < 0.24, false] }) }),
  ]),
];
export const items: LabItem[] = DEMOS.map(({ id, length, what }) => onStage({ id, group: 'fighter', length, wears: true, models: ['fighter', ...new Set((what.holds ?? []).flatMap((kind) => kind ?? []))], make: (shown) => new Played(what, shown) }));
