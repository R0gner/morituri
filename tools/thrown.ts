/**
 * Looks at what is thrown and kills: plays it with the real rules and measures the weapon as it is drawn. npm run moves -- --thrown
 * Metres, degrees, seconds.
 */
import { Object3D, Vector3, type Matrix4 } from 'three/webgpu';
import { Landing } from '../src/landing';
import { numbers, remember, type WeaponKind } from '../src/sim';
import { createFighter } from '../src/view/fighter';
import { KILLERS, step, thrownAt, worldOf, type Named } from '../src/view/fighter/lab';
import { BODY } from '../src/view/fighter/shapes';
import { Things, type Tools } from '../src/view/things';
import { SHAPES } from '../src/view/things/kinds';

export interface Thrown {
  id: string; kind: WeaponKind;
  kills: boolean;
  /** Seconds from the hit of the rules until it is in the body */
  late: number;
  /** While the body falls and at the end: how much of the weapon is in the trunk at least, and how far it comes out behind at most */
  least: number; out: number;
  /** When all is still: how long it is seen from above, how steep, how far from the place of the rules, how high its other end is */
  seen: number; steep: number; far: number; high: number;
  /** The quickest it turns in one step after it went in, and the furthest it goes in one step */
  turns: number; goes: number;
  /** How deep its handle is in an arm, a leg or the head, for so long */
  limb: number; where: string;
  /** The deepest any of it is in the sand after it went in, without what is in the body */
  sand: number;
}
const TRUNK = BODY.filter(({ name }) => ['hip', 'belly', 'chest'].includes(name)), LIMBS = BODY.filter((s) => !TRUNK.includes(s)), SKIN = 1.2, FINE = 0.01;
const p = new Vector3(), q = new Vector3(), u = new Vector3();
/** How far a place is from the skin of a part, below 0: in it */
export function from(at: Vector3, { a, b, r }: (typeof BODY)[number], skin = 1): number {
  u.subVectors(b, a);
  return q.copy(at).sub(a).addScaledVector(u, -Math.max(0, Math.min(1, q.dot(u) / u.lengthSq()))).length() - r * skin;
}
/** The part of a weapon that goes in, from its handle to its end, and its handle */
const lineOf = (kind: WeaponKind): [Vector3, Vector3] => kind === 'axe' ? [new Vector3(0, 0.42, 0), new Vector3(0.25, 0.42, 0)] : [new Vector3(0, SHAPES[kind].pommel, 0), new Vector3(0, SHAPES[kind].tip, 0)];

/** seen: for every step, with the seconds since the hit (-1: before it) and the weapon as it is drawn. BODY is where whoever is hit is drawn. */
export function follow({ id, length, what }: Named, seen?: (since: number, weapon: Matrix4 | null) => void): Thrown {
  const world = worldOf(what), figures = world.fighters.map(() => createFighter('#ffffff')), landing = new Landing(), things = new Things(new Object3D()), kind = what.holds![1]!;
  for (const figure of figures) (figure as unknown as { breath: number }).breath = 0;
  let drawn: Matrix4 | null = null, hit = -1, went = -1, last: Matrix4 | null = null;
  const quads = new Proxy({}, { get: () => () => {} }), tools = { pen: { at() {}, draw(_: unknown, m: Matrix4) { drawn = m.clone(); }, copies: [[0, 0]] }, ground: quads, air: quads } as unknown as Tools;
  things.begin(world, []);
  const r: Thrown = { id, kind, kills: false, late: 9, least: 9, out: 0, seen: 0, steep: 0, far: 9, high: 0, turns: 0, goes: 0, limb: 0, where: '', sand: 0 }, [low, tip] = lineOf(kind), long = low.distanceTo(tip);
  for (let i = 0; i < length / numbers.STEP; i++) {
    const before = remember(world);
    step(what, world);
    const e = world.events.find((o) => o.type === 'hit'), now = i * numbers.STEP;
    if (e?.type === 'hit') { hit = now; r.kills = e.kills; }
    const frame = landing.next({ world, before, blend: 1, slow: 1, seconds: numbers.STEP, events: world.events });
    frame.world.fighters.forEach((f, k) => figures[k]!.show(f, { x: f.x - 6, z: f.y - 6, turn: -f.angle - Math.PI / 2, rise: 0 }, numbers.STEP, 0, { thrown: world.things.some((t) => t.into === k) }));
    drawn = null;
    things.show(frame, tools, figures);
    for (const s of BODY) { const m = figures[1]!.joint(s.joint); s.a.copy(s.from).applyMatrix4(m); s.b.copy(s.to).applyMatrix4(m); }
    seen?.(hit < 0 ? -1 : now - hit, drawn);
    if (hit < 0 || !r.kills || !drawn) continue;
    const at = drawn as Matrix4;
    let inside = 0, behind = 0;
    for (let far = 0; far <= long; far += FINE) {
      p.copy(low).lerp(tip, far / long).applyMatrix4(at);
      if (TRUNK.some((s) => from(p, s, SKIN) < 0)) { inside += FINE; behind = 0; } else behind += FINE;
    }
    if (went < 0 && inside > 0.05) { went = now; r.late = now - hit; }
    if (went >= 0 && now > went + 0.05) {
      r.least = Math.min(r.least, inside);
      if (inside) r.out = Math.max(r.out, behind);
      const { tip: end, pommel } = SHAPES[kind];
      for (let y = pommel; y < end - 0.3; y += 0.04) {
        p.set(0, y, 0).applyMatrix4(at);
        r.sand = Math.max(r.sand, 0.012 - p.y);
        for (const s of kind === 'axe' && y < 0.25 ? BODY : LIMBS) { const deep = 0.012 - from(p, s); if (deep > r.limb) { r.limb = deep; r.where = `${s.name} ${(now - hit).toFixed(2)}`; } }
      }
      if (last) {
        const a = p.set(0, pommel, 0).applyMatrix4(last).clone(), b = p.set(0, pommel, 0).applyMatrix4(at);
        r.goes = Math.max(r.goes, a.distanceTo(b));
        r.turns = Math.max(r.turns, (u.set(0, 1, 0).transformDirection(last).angleTo(q.set(0, 1, 0).transformDirection(at)) * 180) / Math.PI);
      }
    }
    last = went >= 0 ? at : null;
    if (i + 1 < length / numbers.STEP) continue;
    const { pommel, tip: end } = SHAPES[kind], t = world.things[0]!;
    u.set(0, -1, 0).transformDirection(at);
    r.steep = (Math.asin(u.y) * 180) / Math.PI;
    r.high = p.set(0, pommel, 0).applyMatrix4(at).y;
    r.far = 9;
    for (let y = pommel; y <= end; y += FINE) {
      p.set(0, y, 0).applyMatrix4(at);
      r.far = Math.min(r.far, Math.hypot(p.x - t.x + 6, p.z - t.y + 6));
      // Nothing of the body is above it
      if (p.y > 0 && BODY.every((s) => aside(p, s) > 0 || p.y > Math.max(s.a.y, s.b.y) + s.r)) r.seen += FINE * Math.hypot(u.x, u.z);
    }
  }
  things.dispose();
  return r;
}
const flat = new Vector3();
/** The same from above: how far beside a part */
function aside(at: Vector3, { a, b, r }: (typeof BODY)[number]): number {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((at.x - a.x) * dx + (at.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return flat.set(at.x - a.x - dx * t, 0, at.z - a.z - dz * t).length() - r * SKIN;
}

/** From eight sides, as the last kill and in the middle of a round */
export const THROWN: readonly Named[] = KILLERS.flatMap((kind) => [false, true].flatMap((three) => Array.from({ length: 8 }, (_, way) => thrownAt(kind, way, three))));
export function thrownReport(only = /./): string {
  const cm = (n: number): string => (n * 100).toFixed(0).padStart(4);
  return ['                                 late  in>= out<= seen steep  far high turn goes sand limb', ...THROWN.filter(({ id }) => only.test(id)).map((one) => follow(one)).map((r) =>
    `${r.id.padEnd(30)} ${r.kills ? '' : 'NO KILL'} ${r.late.toFixed(2)} ${[r.least, r.out, r.seen].map(cm).join(' ')} ${r.steep.toFixed(0).padStart(4)} ${cm(r.far)} ${cm(r.high)} ${r.turns.toFixed(0).padStart(4)} ${cm(r.goes)} ${cm(r.sand)} ${cm(r.limb)} ${r.where}`)].join('\n');
}
