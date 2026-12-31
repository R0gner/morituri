/**
 * A strike as it is written goes to one place. Whoever it meets stands somewhere else within its reach: nearer, further to the side,
 * or they lie on the sand. So the moment is looked for in which the weapon passes them, and what is still missing then is made up for
 * with the hip, the front foot and a turn of the body, within what looks natural.
 */
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { guardOf, numbers, strikeOf, WEAPONS, wrapDeltaIn, type Arena, type Fighter, type HandSide, type Meeting, type WeaponKind } from '../../sim';
import { turned } from './bones';
import { FEET, FOOT, newPose, sample, TURNS, type Clip, type Pose } from './pose';
import { handIn, HITS } from './touch';

/** Whom a strike meets, seen from whoever strikes, in the axes of the arena */
export interface Meets { who: number; since: number; there: number; x: number; z: number; how: 'stands' | 'lies' | 'shield' | 'clash' }
/** fighters: everybody as they are in this picture, and rest: so many seconds it is before the last step. A step comes in jumps on most screens. */
export function meetingOf(arena: Arena, meets: ReadonlyMap<number, Meeting>, fighters: readonly Fighter[], by: number, at: { x: number; y: number }, rest = 0, pace = 1): Meets | null {
  const met = meets.get(by), soon = met ? null : foreseen(arena, fighters, by, rest, pace), m = met ?? soon, o = m && fighters[m.who];
  if (!m || !o) return null;
  // Whom it will meet is aimed at where they will be then
  const [x, z] = soon ? [soon.x, soon.z] : wrapDeltaIn(arena, o.x - at.x, o.y - at.y), lies = o.state === 'down' || o.state === 'missed' || o.state === 'pinned' || o.state === 'dead';
  return { who: m.who, since: m.since, there: m.there, x, z, how: meets.get(m.who)?.who === by && o.state === 'strike' ? 'clash' : isStopped(fighters[by]!, o) ? 'shield' : lies ? 'lies' : 'stands' };
}

/** From where a blade is about to go into somebody whom no shield covers: the way to whoever strikes, in the axes of the arena. Their shield gives way then, or it would go through that. */
export function threatOf(arena: Arena, meets: ReadonlyMap<number, Meeting>, fighters: readonly Fighter[], who: number, rest = 0, pace = 1): { x: number; z: number } | null {
  const o = fighters[who]!;
  if (!o.holds.some((kind) => kind && WEAPONS[kind].shield)) return null;
  for (const [by, f] of fighters.entries()) {
    if (by === who || f.state !== 'strike' || strikeOf(f.holds[f.hand]).effect !== 'kill') continue;
    const m = meetingOf(arena, meets, fighters, by, f, rest, pace);
    if (m?.who !== who || m.how !== 'stands' || m.since < -GIVES || m.since > m.there + 0.1) continue;
    const [x, z] = wrapDeltaIn(arena, f.x - o.x, f.y - o.y);
    return { x, z };
  }
  return null;
}
/** Seconds before the blow */
const GIVES = 0.13;

/** What is held up stops a strike before the body: a shield every one, everything else only a fist */
function isStopped(a: Fighter, o: Fighter): boolean {
  const guard = guardOf(o);
  return !!guard && (guard.by === 'shield' || !a.holds[a.hand]);
}
const LIES = new Set(['down', 'missed', 'pinned']);
/** So long before the blow somebody looks for whom it will meet, in seconds, and steps towards them */
const LOOKS = 0.3;
/** So often within the active time it is looked whether somebody is in reach, and so often it is halved when that begins */
const PARTS = 6, HALVES = 6;
/**
 * Whom the strike will meet if both go on as they do: then since is negative. As the rules find it out: whoever is in reach at any moment
 * of the active time, also somebody who only walks into it at its end. x, z: how far away they are then, and in which direction for a body as it is turned now.
 */
function foreseen(arena: Arena, fighters: readonly Fighter[], by: number, rest: number, pace: number): Meeting & { x: number; z: number } | null {
  const f = fighters[by]!, { windup, active, reach, arc, effect } = strikeOf(f.holds[f.hand]), begins = windup - f.time + rest, ends = begins + active;
  if (f.state !== 'strike' || begins > LOOKS || ends <= 0) return null;
  let found: Meeting & { x: number; z: number } | null = null, soonest = Infinity, least = Infinity;
  for (const o of fighters) {
    if (o === f || o.state === 'dead' || o.state === 'roll' || f.struck.includes(o.id) || (effect !== 'kill' && LIES.has(o.state))) continue;
    const [x, y] = wrapDeltaIn(arena, o.x - f.x, o.y - f.y), vx = o.vx - f.vx, vy = o.vy - f.vy;
    const meets = (t: number): boolean => {
      const dx = x + vx * t, dy = y + vy * t, far = Math.hypot(dx, dy);
      return far <= reach + numbers.RADIUS && (far <= numbers.RADIUS || Math.abs(turnTo((Math.atan2(dy, dx) - f.angle) / RAD)) * RAD <= arc / 2 + Math.asin(numbers.RADIUS / far));
    };
    let from = Math.max(0.001, begins), to = from;
    for (let i = 1; !meets(to) && i <= PARTS; i++) { from = to; to = Math.max(from, begins + (active * i) / PARTS); }
    if (!meets(to)) continue;
    if (to > from) for (let i = 0; i < HALVES; i++) { const middle = (from + to) / 2; if (meets(middle)) to = middle; else from = middle; }
    const dx = x + vx * to, dz = y + vy * to, far = Math.hypot(dx, dz);
    if (to > soonest || (to === soonest && far >= least)) continue;
    soonest = to;
    least = far;
    // Until the active time whoever strikes turns with them. From then on they cannot, and see them go to the side.
    const turns = Math.max(0, begins), way = Math.atan2(y, x) + Math.atan2(dz, dx) - Math.atan2(y + vy * turns, x + vx * turns);
    found = { who: o.id, since: -to / pace, there: 2 * numbers.STEP, x: Math.cos(way) * far, z: Math.sin(way) * far };
  }
  return found;
}

/** clip: when it is there. yaw: to the left, tilt: down to them, both in degrees. right, fore, drop: of the hip. */
export interface Aim { clip: number; yaw: number; tilt: number; way: number; right: number; fore: number; drop: number; misses: number }

/** From where to where on the handle and the blade it may be, and how far behind (+) or before (-) the middle of the body it ends */
const USES: Readonly<Record<WeaponKind | 'fist', { points: readonly (readonly [number, number, number])[]; deep: number }>> = (() => {
  const along = (tip: number, from: number): [number, number, number][] => [0, 0.25, 0.5, 0.75, 1].map((part) => [0, tip * (from + (1 - from) * part), 0]);
  const edge = (kind: WeaponKind) => HITS[kind].slice(-1), hand = [[0, 0, 0]] as const;
  return {
    sword: { points: along(0.69, 0.4), deep: 0.05 }, greatsword: { points: along(1.12, 0.4), deep: 0.05 }, axe: { points: [...edge('axe'), ...along(0.52, 0.3)], deep: 0 }, halberd: { points: [...edge('halberd'), ...along(1.6, 0.25)], deep: 0 },
    spear: { points: along(0.98, 0.92), deep: 0.1 }, longSpear: { points: [...along(1.7, 0.95), ...along(1.4, 0.4)], deep: 0.1 },
    stone: { points: hand, deep: -0.14 }, fist: { points: hand, deep: -0.13 }, roundShield: { points: hand, deep: -0.17 }, largeShield: { points: hand, deep: -0.12 },
  };
})();
const HEIGHTS = { stands: [0.8, 1.5], shield: [0.9, 1.4], lies: [0.12, 0.26], clash: [1, 1.5] } as const;
/** The hip goes so far at most, back and forward. lies: back from whoever lies at their feet, or a long weapon only passes above them, and with a weapon for both hands from a shield. */
const STEP = { back: 0.42, lies: 0.75, fore: 0.8 };
const RAD = Math.PI / 180, pose = newPose(), grip = new Matrix4(), at = new Vector3(), end = new Vector3(), clamp = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));

/** right, fore: where they are, seen from the body. from: the movement is there already. before: what it was aimed at so far, to stay close to that. */
export function aimAt(clip: Clip, kind: WeaponKind | null, hand: HandSide, holds: Matrix4, right: number, fore: number, how: Meets['how'], from = 0, before: Aim | null = null): Aim {
  const { points, deep } = USES[kind ?? 'fist'], { arc } = strikeOf(kind), sweeps = arc > 0.8 && !!kind && !WEAPONS[kind].shield && kind !== 'stone', [blow, over] = clip.marks, start = Math.min(over, Math.max(blow, from));
  // Only somebody who is very near is met by the handle
  const [low, high] = HEIGHTS[how], far = Math.hypot(right, fore) || 0.01, ux = right / far, uz = -fore / far, way = Math.atan2(-ux, -uz) / RAD, goal = far + (how === 'shield' ? -0.42 : deep);
  // The point of a blade does not end in the sand
  const tip = HITS[kind ?? 'fist'][HITS[kind ?? 'fist'].length > 5 ? 4 : HITS[kind ?? 'fist'].length - 1]!;
  // A long weapon does not go past a shield that stops it: its end is in front of that
  const long = how === 'shield' && !!kind && WEAPONS[kind].hands === 2;
  const most = sweeps ? 30 : (arc / 2) / RAD + 28;
  let best: Aim | null = null, least = Infinity;
  for (let i = 0; i <= 20; i++) {
    const t = start + ((over - start) * i) / 20;
    sample(pose, clip, t, hand);
    grip.copy(handIn(pose, hand)).multiply(holds);
    end.set(...tip).applyMatrix4(grip);
    for (let n = 0; n < points.length; n++) {
      const point = points[n]!;
      if (long && point[1] < tip[1] * 0.9) continue;
      at.set(...point).applyMatrix4(grip);
      const yaw = clamp(turnTo(way - Math.atan2(-at.x, -at.z) / RAD), -most, most), c = Math.cos(yaw * RAD), s = Math.sin(yaw * RAD);
      const x = at.x * c + at.z * s, z = at.z * c - at.x * s, hx = pose[0]! * c + pose[2]! * s, hz = pose[2]! * c - pose[0]! * s;
      // Seen along the way to them and across it. The hip is what the body leans down from.
      const along = (x - hx) * ux + (z - hz) * uz, side = x * -uz + z * ux, hip = hx * ux + hz * uz, up = at.y - pose[1]!;
      const endAlong = (end.x * c + end.z * s - hx) * ux + (end.z * c - end.x * s - hz) * uz;
      for (let tilt = -20; tilt <= (how === 'lies' ? 65 : 20); tilt += 5) {
        const tc = Math.cos(tilt * RAD), ts = Math.sin(tilt * RAD), drop = Math.max(0, tilt) * 0.0055, y = pose[1]! - drop + up * tc - along * ts, is = hip + along * tc + up * ts;
        const missing = goal - is, step = clamp(missing, how === 'lies' || long ? -STEP.lies : -STEP.back, STEP.fore), across = clamp(-side, -0.25, 0.25), high2 = Math.max(0, low - y, y - high), sand = Math.max(0, 0.04 - (pose[1]! - drop + (end.y - pose[1]!) * tc - endAlong * ts));
        const misses = Math.hypot(missing - step, -side - across, high2), costs = misses * 6 + sand * 6 + Math.abs(step) + Math.abs(across) * 1.5 + Math.abs(tilt) * 0.008 + (n >= 5 || (n && points[0]![0]) ? 0.25 : 0) + Math.abs(yaw) * 0.004 + (before ? Math.abs(t - before.clip) * 2 + Math.abs(yaw - before.yaw) * 0.005 + Math.abs(tilt - before.tilt) * 0.005 : 0);
        if (costs >= least) continue;
        least = costs;
        best = { clip: t, yaw, tilt, way, right: ux * step - uz * across, fore: -(uz * step + ux * across), drop, misses };
      }
    }
  }
  return best!;
}
/** Between two of them */
export function between(a: Aim, b: Aim, part: number): Aim {
  const mix = (x: number, y: number): number => x + (y - x) * part;
  return { clip: b.clip, yaw: mix(a.yaw, b.yaw), tilt: mix(a.tilt, b.tilt), way: a.way + turnTo(b.way - a.way) * part, right: mix(a.right, b.right), fore: mix(a.fore, b.fore), drop: mix(a.drop, b.drop), misses: b.misses };
}
const turnTo = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;

const lean = new Quaternion(), was = new Quaternion(), axis = new Vector3();
/** much: 0 as it was written, 1 as it was aimed. act: the movement alone, p: over whatever the legs do. */
export function apply(p: Pose, act: Pose, aim: Aim, much: number): void {
  const yaw = aim.yaw * RAD * much, c = Math.cos(yaw), s = Math.sin(yaw), way = aim.way * RAD;
  const x = act[0]! * c + act[2]! * s + aim.right * much, y = act[1]! - aim.drop * much, z = act[2]! * c - act[0]! * s - aim.fore * much;
  p[0]! += (x - p[0]!) * much;
  p[1]! += (y - p[1]!) * much;
  p[2]! += (z - p[2]!) * much;
  // Around what lies across the way to them, so that whatever is in front goes down
  lean.setFromAxisAngle(axis.set(-Math.cos(way), 0, Math.sin(way)), aim.tilt * RAD * much).multiply(turned(yaw / RAD, 0, 0, was));
  lean.multiply(was.fromArray(p, TURNS)).toArray(p, TURNS);
  const front = p[FEET + 2]! < p[FEET + FOOT + 2]! ? 0 : 1;
  for (const side of [0, 1]) {
    const i = FEET + side * FOOT, share = side === front ? 1 : 0.35;
    p[i]! += aim.right * share * much;
    p[i + 2]! -= aim.fore * share * much;
  }
}
