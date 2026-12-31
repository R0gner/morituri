/**
 * The hands. The model has fists, and the joints of the fingers lie where they are in a fist. One number says how far a hand is open:
 * 0 is a fist, RELAXED hangs loosely, 1 is flat with the fingers spread. Whatever holds something is a fist.
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { guardOf, type Fighter, type HandSide } from '../../sim';
import { ARM, RESTS } from './bones';

const RAD = MathUtils.DEG2RAD, { clamp, lerp } = MathUtils;
/** Name, how far it is spread, and its three joints in the fist of the right hand. The left one is the mirror image. A test compares them with the model. */
const FINGERS = [
  ['index', 11, [0.8239, 1.4483, 0.0248], [0.8328, 1.4170, 0.0252], [0.8057, 1.4103, 0.0256]],
  ['middle', 2, [0.8219, 1.4508, 0.0503], [0.8321, 1.4147, 0.0512], [0.8029, 1.4075, 0.0518]],
  ['ring', -7, [0.8159, 1.4507, 0.0778], [0.8257, 1.4161, 0.0776], [0.7982, 1.4094, 0.0773]],
  ['pinky', -18, [0.8050, 1.4495, 0.1000], [0.8136, 1.4190, 0.1010], [0.7870, 1.4125, 0.1019]],
  ['thumb', 0, [0.7403, 1.4280, 0.0243], [0.7780, 1.4169, 0.0287], [0.8047, 1.4025, 0.0471]],
] as const;
/** How far each joint is bent, in degrees: the fist is that of art/fighter/_body.py */
const FIST = [72, 92, 45], LOOSE = [26, 36, 22], FLAT = [-4, 5, 4];
export const RELAXED = 0.6;

const around = (y: number, z: number): Quaternion => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), y * RAD).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), z * RAD));
/** The same for the thumb, each joint against the straight hand */
const THUMB = [around(-30, 14)];
THUMB.push(THUMB[0]!.clone().multiply(around(-34, -10)));
THUMB.push(THUMB[1]!.clone().multiply(around(-34, 0)));
const STRAIGHT = new Quaternion();

/** All joints of a hand, one finger after the other */
export const PER_HAND = FINGERS.length * 3;
export const FINGER_NAMES = (['l', 'r'] as const).flatMap((x) => FINGERS.flatMap(([name]) => [1, 2, 3].map((k) => `${name}_0${k}_${x}`)));
const mirrored = ([x, y, z]: readonly [number, number, number], side: HandSide): Vector3 => new Vector3(side ? x : -x, y, z);
export const FINGER_RESTS = ([0, 1] as const).flatMap((side) => FINGERS.flatMap(([, , ...joints]) => joints.map((p) => mirrored(p, side))));

/** How the joint k of a finger is turned against the fist, right hand */
function turnOf(finger: number, k: number, open: number): Quaternion {
  const [name, spread] = FINGERS[finger]!, loose = Math.min(1, open / RELAXED), flat = clamp((open - RELAXED) / (1 - RELAXED), 0, 1);
  if (name === 'thumb') return new Quaternion().slerpQuaternions(THUMB[k]!, STRAIGHT, 0.6 * loose + 0.4 * flat).multiply(THUMB[k]!.clone().invert());
  // The little finger hangs further than the first one
  const hangs = 1 + (finger - 1) * 0.14, bent = (i: number): number => lerp(lerp(FIST[i]!, LOOSE[i]! * hangs, loose), FLAT[i]!, flat);
  let less = 0;
  for (let i = 0; i <= k; i++) less += FIST[i]! - bent(i);
  return around(spread * flat, less);
}
/** Mirrored at the middle of the body */
const mirror = (q: Quaternion): Quaternion => q.set(q.x, -q.y, -q.z, q.w);

const STEPS = 32, known = new Map<number, Matrix4[]>(), ONE = new Vector3(1, 1, 1);
/** From the hand joint to every joint of its fingers */
export function fingersAt(side: HandSide, open: number): readonly Matrix4[] {
  const step = Math.round(clamp(open, 0, 1) * STEPS), key = step * 2 + side, there = known.get(key);
  if (there) return there;
  const made: Matrix4[] = [], hand = RESTS[ARM[side] + 3]!, rests = FINGER_RESTS.slice(side * PER_HAND);
  FINGERS.forEach((_, finger) => {
    const at = rests[finger * 3]!.clone().sub(hand);
    for (let k = 0; k < 3; k++) {
      const turn = turnOf(finger, k, step / STEPS), rest = rests[finger * 3 + k]!, next = rests[finger * 3 + k + 1];
      if (!side) mirror(turn);
      made.push(new Matrix4().compose(at, turn, ONE));
      if (k < 2) at.add(next!.clone().sub(rest).applyQuaternion(turn));
    }
  });
  known.set(key, made);
  return made;
}

/** An empty hand in each state: the one that is busy, and the other one */
const EMPTY: Record<Fighter['state'], readonly [busy: number, other: number]> = {
  rising: [RELAXED, RELAXED], free: [RELAXED, RELAXED], raise: [RELAXED, RELAXED], strike: [0, 0.35], throw: [0.9, 0.75], roll: [0.8, 0.8], stagger: [1, 1],
  down: [1, 1], missed: [1, 1], getup: [1, 1], jump: [0.9, 0.9], pin: [0, 0.4], pinned: [0.85, 0.85], dead: [1, 1],
};
/** A dead hand goes limp after so many seconds */
const LIMP = 0.7;
const GUARD = 0.3;
/** Per second: a fist is quick */
const OPENS = 9, CLOSES = 16;

export class Hands {
  readonly open: [number, number] = [0, 0];
  /** wanted: what the movement says about it, otherwise the state does */
  next(f: Fighter, seconds: number, wanted: readonly [number, number] | null): void {
    for (const side of [0, 1] as const) {
      const to = f.holds[side] ? 0 : wanted?.[side] ?? this.empty(f, side), now = this.open[side];
      this.open[side] = now + clamp(to - now, -CLOSES * seconds, OPENS * seconds);
    }
  }
  private empty(f: Fighter, side: HandSide): number {
    if (f.state === 'dead' && f.time > LIMP) return RELAXED;
    if (guardOf(f) && guardOf(f)!.by !== 'shield') return 0;
    // With nothing at all they stand in guard, ready for a fist
    if (f.state === 'free' && !f.holds[0] && !f.holds[1]) return lerp(GUARD, RELAXED, clamp(Math.hypot(f.vx, f.vy) / 3, 0, 1));
    return EMPTY[f.state][side === f.hand ? 0 : 1];
  }
}
