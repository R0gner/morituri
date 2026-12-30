/**
 * A pose is a row of numbers, so that many of them can be stored, mixed and mirrored without making garbage:
 *   place of the pelvis (3) | 14 rotations against the parent (4 each): pelvis, spine 3, neck, head, left arm 4, right arm 4
 *   | for the left and the right leg: ankle (3), rotation of the foot (4), toes (1), where the knee points (3), seen from the body
 * Legs are no rotations: feet stay where they are, and knees are worked out for every picture.
 */
import type { HandSide } from '../../sim';

export type Pose = Float32Array;
export const TURNS = 3, FEET = TURNS + 14 * 4, FOOT = 11, SIZE = FEET + 2 * FOOT;
/** The place in the row of a rotation, by the number of the joint */
export const turnOf = (joint: number): number => TURNS + joint * 4;
export const ARMS = [turnOf(6), turnOf(10)] as const, ARM_SIZE = 16;
export const newPose = (): Pose => new Float32Array(SIZE);

/** Rotations next to each other, from the first to the last place, the short way */
function mixTurns(out: Float32Array, a: Float32Array, b: Float32Array, from: number, to: number, w: number): void {
  for (let i = from; i < to; i += 4) {
    const same = a[i]! * b[i]! + a[i + 1]! * b[i + 1]! + a[i + 2]! * b[i + 2]! + a[i + 3]! * b[i + 3]!, sign = same < 0 ? -1 : 1;
    let s = w * sign, v = 1 - w;
    // Far from each other the straight way would be quick in the middle and slow at both ends
    if (same * sign < 0.8) {
      const angle = Math.acos(Math.min(1, same * sign)), k = 1 / Math.sin(angle);
      s = Math.sin(w * angle) * k * sign;
      v = Math.sin(v * angle) * k;
    }
    const x = a[i]! * v + b[i]! * s, y = a[i + 1]! * v + b[i + 1]! * s, z = a[i + 2]! * v + b[i + 2]! * s, q = a[i + 3]! * v + b[i + 3]! * s;
    const k = 1 / Math.sqrt(x * x + y * y + z * z + q * q || 1);
    out[i] = x * k;
    out[i + 1] = y * k;
    out[i + 2] = z * k;
    out[i + 3] = q * k;
  }
}
function mixNumbers(out: Float32Array, a: Float32Array, b: Float32Array, from: number, to: number, w: number): void {
  for (let i = from; i < to; i++) out[i] = a[i]! + (b[i]! - a[i]!) * w;
}
export function mixBody(out: Pose, a: Pose, b: Pose, w: number): void {
  mixNumbers(out, a, b, 0, TURNS, w);
  mixTurns(out, a, b, TURNS, FEET, w);
}
/** Hip, back and head, without what hangs from them */
export function mixTrunk(out: Pose, a: Pose, b: Pose, w: number): void {
  mixNumbers(out, a, b, 0, TURNS, w);
  mixTurns(out, a, b, TURNS, ARMS[0], w);
}
export function mixArm(out: Pose, a: Pose, b: Pose, side: HandSide, w: number): void { mixTurns(out, a, b, ARMS[side], ARMS[side] + ARM_SIZE, w); }
export function mixFeet(out: Pose, a: Pose, b: Pose, w: number): void {
  for (let f = FEET; f < SIZE; f += FOOT) {
    mixNumbers(out, a, b, f, f + 3, w);
    mixTurns(out, a, b, f + 3, f + 7, w);
    mixNumbers(out, a, b, f + 7, f + FOOT, w);
  }
}
/** out may be a or b */
export function mix(out: Pose, a: Pose, b: Pose, w: number): void {
  mixBody(out, a, b, w);
  mixFeet(out, a, b, w);
}

/**
 * As mix(), for a b that moves while w grows. Two poses far from each other, as head down in a roll and standing, may change on the way which
 * way around is the shorter one, and the body would be somewhere else at once: so it stays with the one it began with.
 * toward: b in the last picture, it is filled with this one. begins: there was none yet.
 */
export function mixOn(out: Pose, a: Pose, b: Pose, w: number, toward: Pose, begins: boolean): void {
  if (begins) toward.set(a);
  for (let i = TURNS; i < FEET; i += 4) {
    const same = b[i]! * toward[i]! + b[i + 1]! * toward[i + 1]! + b[i + 2]! * toward[i + 2]! + b[i + 3]! * toward[i + 3]! < 0 ? -1 : 1;
    for (let k = i; k < i + 4; k++) toward[k] = b[k]! * same;
  }
  mix(out, a, b, w);
  for (let i = TURNS; i < FEET; i += 4) {
    const dot = a[i]! * toward[i]! + a[i + 1]! * toward[i + 1]! + a[i + 2]! * toward[i + 2]! + a[i + 3]! * toward[i + 3]!;
    if (dot >= 0) continue;
    const angle = Math.acos(Math.max(-1, dot)), sin = Math.sin(angle);
    if (sin < 1e-3) continue;
    const from = Math.sin((1 - w) * angle) / sin, to = Math.sin(w * angle) / sin;
    for (let k = i; k < i + 4; k++) out[k] = a[k]! * from + toward[k]! * to;
  }
}

function mirrorTurns(out: Float32Array, to: number, a: Float32Array, from: number, count: number): void {
  for (let i = 0; i < count * 4; i += 4) {
    out[to + i] = a[from + i]!;
    out[to + i + 1] = -a[from + i + 1]!;
    out[to + i + 2] = -a[from + i + 2]!;
    out[to + i + 3] = a[from + i + 3]!;
  }
}
export function mirrorArm(out: Pose, a: Pose, from: HandSide): void { mirrorTurns(out, ARMS[from ? 0 : 1], a, ARMS[from], 4); }
/** Left becomes right. out must not be a. */
export function mirror(out: Pose, a: Pose): void {
  out[0] = -a[0]!;
  out[1] = a[1]!;
  out[2] = a[2]!;
  mirrorTurns(out, TURNS, a, TURNS, 6);
  mirrorArm(out, a, 0);
  mirrorArm(out, a, 1);
  for (let side = 0; side < 2; side++) {
    const to = FEET + side * FOOT, from = FEET + (1 - side) * FOOT;
    out[to] = -a[from]!;
    out[to + 1] = a[from + 1]!;
    out[to + 2] = a[from + 2]!;
    mirrorTurns(out, to + 3, a, from + 3, 1);
    out[to + 7] = a[from + 7]!;
    out[to + 8] = -a[from + 8]!;
    out[to + 9] = a[from + 9]!;
    out[to + 10] = a[from + 10]!;
  }
}

/** A movement worked out in advance, picture by picture. both: with both hands on one handle, the left one so far below the right one. */
export interface Clip { length: number; rate: number; poses: Pose[]; marks: readonly [number, number]; both: boolean; below: number }
const half = newPose();
/** The pose at this time. As it was written the right hand does it, for the left hand it is mirrored. */
export function sample(out: Pose, clip: Clip, time: number, hand: HandSide = 1): void {
  const t = Math.max(0, Math.min(clip.poses.length - 1.0001, time * clip.rate)), i = Math.floor(t), to = hand ? out : half;
  mix(to, clip.poses[i]!, clip.poses[i + 1]!, t - i);
  if (!hand) mirror(out, half);
}
/** The same pose for a body that looks somewhere else: so many radians further to the left */
export function spin(p: Pose, angle: number): void {
  const c = Math.cos(angle), s = Math.sin(angle), hs = Math.sin(angle / 2), hc = Math.cos(angle / 2);
  const place = (i: number): void => { const x = p[i]!, z = p[i + 2]!; p[i] = x * c + z * s; p[i + 2] = z * c - x * s; };
  const turn = (i: number): void => {
    const x = p[i]!, y = p[i + 1]!, z = p[i + 2]!, w = p[i + 3]!;
    p[i] = hc * x + hs * z;
    p[i + 1] = hc * y + hs * w;
    p[i + 2] = hc * z - hs * x;
    p[i + 3] = hc * w - hs * y;
  };
  place(0);
  turn(TURNS);
  for (let f = FEET; f < SIZE; f += FOOT) { place(f); turn(f + 3); place(f + 8); }
}
