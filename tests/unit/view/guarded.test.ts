/** What a shield does in the picture is what it does in the rules: whatever kills does not come through it, and whatever it stops does not reach the body. Point 4 of #82. */
import { Color, Matrix4, Vector3 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { Landing } from '../../../src/landing';
import { createWorld, emptyInput, numbers, remember, stepWorld, strikeOf, WEAPONS, type Arena, type GameEvent, type WeaponKind } from '../../../src/sim';
import { meetingOf, threatOf } from '../../../src/view/fighter/aim';
import { Figure } from '../../../src/view/fighter/figure';
import { BOARD } from '../../../src/view/fighter/shapes';
import { HITS } from '../../../src/view/fighter/touch';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

const ARENA: Arena = { id: 'test', width: 60, height: 60, walls: [], columns: [], places: [{ x: 10, y: 30 }, { x: 40, y: 30 }, { x: 30, y: 10 }], boxes: [] };
type Shield = keyof typeof BOARD;
const p = new Vector3(), q = new Vector3(), m = new Matrix4();
/** How far the end of a weapon is behind the board of a shield it goes through, in metres. Within a few centimetres of the rim it may be beside it. */
function through(weapon: Matrix4, kind: WeaponKind, held: Matrix4, shield: Shield): number {
  const { wide, high, z } = BOARD[shield], long = Math.max(...HITS[kind].map((h) => h[1]));
  m.copy(held).invert().multiply(weapon);
  p.set(0, 0, 0).applyMatrix4(m);
  q.set(0, long, 0).applyMatrix4(m);
  if ((p.z - z) * (q.z - z) >= 0) return 0;
  p.lerp(q, (z - p.z) / (q.z - p.z));
  return Math.hypot(p.x / wide, p.y / high) < 0.85 ? p.distanceTo(q) : 0;
}
const joints = (figure: Figure): Vector3[] => [0, 2, 3, 5].map((i) => new Vector3().setFromMatrixPosition(figure.joint(i) as Matrix4));
/** From the end of a weapon to the middle of a body */
function deep(weapon: Matrix4, kind: WeaponKind, who: Figure): number {
  const line = joints(who), way = new Vector3();
  let least = Infinity;
  for (const point of HITS[kind].slice(2)) {
    p.set(...point).applyMatrix4(weapon);
    for (let j = 0; j < 3; j++) {
      way.copy(line[j + 1]!).sub(line[j]!);
      const t = Math.max(0, Math.min(1, q.copy(p).sub(line[j]!).dot(way) / way.lengthSq()));
      q.copy(line[j]!).addScaledVector(way, t);
      least = Math.min(least, p.distanceTo(q));
    }
  }
  return least;
}

interface Seen { ends: GameEvent['type'] | null; through: number; deep: number }
/** side: degrees from where the shield looks to whoever strikes. up, down: steps of the shield, seen from the step in which the strike can hit. */
function seen(kind: WeaponKind, shield: Shield, far: number, side: number, up: number, down: number, others: boolean, breath: number): Seen {
  const world = createWorld({ arena: ARENA, people: ['a', 'b', 'c'].slice(0, others ? 3 : 2), seed: 1 }), [f, o] = world.fighters, landing = new Landing(), figures = world.fighters.map(() => new Figure(new Color(), breath));
  world.phase = 'fight';
  world.nextBox = world.nextSpear = Infinity;
  for (const g of world.fighters) g.state = 'free';
  const a = (side * Math.PI) / 180, two = WEAPONS[kind].hands === 2, hits = 30, begins = hits - Math.round(strikeOf(kind).windup / numbers.STEP);
  Object.assign(f!, { x: 30, y: 30, angle: 0, holds: [two ? kind : null, kind] });
  Object.assign(o!, { x: 30 + far, y: 30, angle: Math.PI + a, holds: [shield, 'sword'] });
  const out: Seen = { ends: null, through: 0, deep: Infinity };
  let last = 0;
  for (let i = 0; i < 60; i++) {
    const before = remember(world), block = i >= hits + up && i < hits + down;
    stepWorld(world, world.fighters.map((_, k) => ({ ...emptyInput(), lookX: Math.cos(k === 1 ? Math.PI + a : 0), lookY: Math.sin(k === 1 ? Math.PI + a : 0), strike: !k && i === begins, block: k === 1 && block })));
    const { world: shown, events, meets } = landing.next({ world, before, blend: 1, slow: 1, seconds: numbers.STEP, events: world.events });
    shown.fighters.forEach((g, k) => figures[k]!.show(g, { x: g.x, z: g.y, turn: -g.angle - Math.PI / 2, rise: 0 }, numbers.STEP, 0, { meets: meetingOf(ARENA, meets!, shown.fighters, k, g), threat: threatOf(ARENA, meets!, shown.fighters, k) }));
    const end = events.find((e) => e.type === 'block' || (e.type === 'hit' && e.who === 1));
    // At the moment of the hit. With it the shield falls out of their hand, or whoever struck staggers.
    if (shown.fighters[1]!.holds[0] === shield) { out.through = Math.min(last, through(figures[0]!.hands[1], kind, figures[1]!.hands[0], shield)); last = through(figures[0]!.hands[1], kind, figures[1]!.hands[0], shield); }
    out.deep = deep(figures[0]!.hands[1], kind, figures[1]!);
    if (end) { out.ends = end.type; break; }
  }
  return out;
}

const SIDES = [-110, -90, -75, -60, -45, -20, 0, 20, 45, 60, 75, 90, 110];
/** Raised long ago, just in time, too late, and lowered: long ago, a moment ago, and in the very step */
const TIMES = [[-25, 99], [-2, 99], [0, 99], [1, 99], [-25, -10], [-25, -8], [-25, -6], [-25, -4], [-25, -3], [-25, 0]] as const;
/** Seconds: a shield is a little higher or lower with each breath, and one takes 3.3 s */
const BREATHS = [0, 2, 4];
const KINDS = ['spear', 'sword', 'axe', 'longSpear', 'greatsword', 'halberd'] as const;

test.each(KINDS.flatMap((kind) => (['roundShield', 'largeShield'] as const).map((shield) => [kind, shield] as const)))('%s against a %s: what is stopped does not reach the body, what kills does not come through the shield', (kind, shield) => {
  const wrong: string[] = [], late = new Set<string>(), { reach } = strikeOf(kind);
  let kills = 0, stops = 0;
  // The handle of a long spear is beside a shield that is as close as this
  for (const far of [kind === 'longSpear' ? 1.6 : 1, reach, reach + 0.3]) for (const [up, down] of TIMES) for (const side of SIDES) for (const breath of BREATHS) {
    const { ends, through, deep } = seen(kind, shield, far, side, up, down, side % 2 === 0, breath), words = `${far.toFixed(1)} m, ${side} degrees, shield ${up} to ${down}`;
    if (ends === 'hit') kills++;
    if (ends === 'block') stops++;
    if (ends === 'hit' && through > 0.06) { if (up < 0 && down >= -6) late.add(words); else wrong.push(`${words}, breath ${breath}: kills through the shield, ${through.toFixed(2)} m behind it`); }
    // The skin is there. Whoever raises it in the last moment, or stands as close as this, has the point at it already.
    if (ends === 'block' && up < -2 && far > 1 && deep < 0.18) wrong.push(`${words}, breath ${breath}: is stopped ${deep.toFixed(2)} m from the middle of the body`);
  }
  expect(wrong).toEqual([]);
  // Hit in the very moment in which it goes down: no arm is always quick enough for that. A few in a hundred kills.
  expect(late.size, [...late].join('\n')).toBeLessThan(8);
  expect(kills).toBeGreaterThan(100);
  expect(stops).toBeGreaterThan(50);
}, 180_000);
