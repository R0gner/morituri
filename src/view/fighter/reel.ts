/** How a blow goes through whoever it meets: away from where it came from, and for each cause so that it can be told apart from above */
import { MathUtils, Quaternion, Vector3 } from 'three/webgpu';
import { numbers, type Fighter } from '../../sim';
import { ARM, CHEST, turned } from './bones';
import { turnOf, type Pose } from './pose';

const { smoothstep } = MathUtils, RAD = MathUtils.DEG2RAD;
/**
 * Degrees and metres. lean: the upper body, away from the blow. twist: a shoulder is thrown back. drop: into the knees. arms: both
 * fly out, busy: the one that did it, or held the shield, flies back. long: seconds until it is over, it may go on while walking.
 */
interface Kind { lean: number; twist: number; drop: number; arms: number; busy: number; long: number }
const FIST: Kind = { lean: 36, twist: 34, drop: 0.05, arms: 26, busy: 0, long: 0.36 };
const KINDS: readonly (readonly [seconds: number, kind: Kind])[] = [
  [numbers.STAGGER.fist, FIST],
  [numbers.STAGGER.clash, { lean: 30, twist: 14, drop: 0.09, arms: 34, busy: 66, long: 0.42 }],
  [numbers.STAGGER.blocked, { lean: 34, twist: 40, drop: 0.07, arms: 12, busy: 92, long: 0.48 }],
  [numbers.STAGGER.torn, { lean: 42, twist: 62, drop: 0.08, arms: 30, busy: 96, long: 0.6 }],
  [numbers.STAGGER.broken, { lean: 52, twist: 56, drop: 0.15, arms: 44, busy: 100, long: 0.72 }],
  [numbers.STAGGER.perfect, { lean: 60, twist: 26, drop: 0.17, arms: 84, busy: 100, long: 0.85 }],
];
/** Behind a shield that holds: into the knees, not away */
const JAR: Kind = { lean: 15, twist: 10, drop: 0.09, arms: 0, busy: -14, long: 0.26 };
/** So long until it arrives, in seconds. A shield gives way a little, so it comes softer. */
const ARRIVES = 0.045, INTO_SHIELD = 0.085;
const PARTS = [[0, 0.42], [1, 0.2], [2, 0.2], [CHEST, 0.18]] as const, axis = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion();

export class Reel {
  /** How much of it there is now, 0 to 1 */
  much = 0;
  /** Degrees, for the head */
  pitch = 0;
  yaw = 0;
  private kind = FIST;
  private age = 9;
  private right = 0;
  private fore = 0;
  private busy = 1;

  /** f has just begun to stagger. The push still is as the rules gave it. */
  begin(f: Fighter, turn: number): void {
    this.kind = KINDS.reduce((best, k) => (Math.abs(k[0] - f.lasts) < Math.abs(best[0] - f.lasts) ? k : best))[1];
    this.start(f.vx, f.vy, turn, f.hand);
  }
  /** Something meets the block, from there */
  jar(x: number, z: number, turn: number, hand: number): void {
    this.kind = JAR;
    this.start(x, z, turn, hand);
  }
  private start(x: number, z: number, turn: number, hand: number): void {
    const c = Math.cos(turn), s = Math.sin(turn), far = Math.hypot(x, z);
    this.age = 0;
    this.busy = hand;
    // Without a push: back
    this.right = far > 0.05 ? (x * c - z * s) / far : 0;
    this.fore = far > 0.05 ? (-x * s - z * c) / far : -0.6;
  }
  next(seconds: number): void {
    this.age += seconds;
    const { long } = this.kind, t = this.age / long;
    // There at once, stays for a moment, then up again and a little over it
    this.much = this.age > long * 1.3 ? 0 : smoothstep(this.age, -0.01, this.kind === JAR ? INTO_SHIELD : ARRIVES) * (1 - 1.1 * smoothstep(t, 0.32, 1) + 0.1 * smoothstep(t, 1, 1.3));
    const e = this.much, { lean, twist } = this.kind;
    this.pitch = this.fore * lean * 0.45 * e;
    this.yaw = -this.right * twist * 0.5 * e;
  }
  /** Over a body that stands or walks, before the head is turned */
  body(p: Pose): void {
    const e = this.much, { lean, twist, drop } = this.kind;
    if (!e) return;
    p[0]! += this.right * 0.13 * e;
    p[1]! -= drop * Math.abs(e);
    p[2]! -= this.fore * 0.13 * e;
    // The shoulder that was hit goes back: with a blow from the front the one of the hand that was busy
    const way = this.busy ? -1 : 1;
    for (const [joint, part] of PARTS) {
      const i = turnOf(joint);
      turned(joint ? way * twist * part * e : 0, this.fore * lean * part * e, this.right * lean * part * e, qb).multiply(qa.fromArray(p, i)).toArray(p, i);
    }
  }
  arms(p: Pose): void {
    const e = this.much, { arms, busy } = this.kind;
    if (!e) return;
    for (const side of [0, 1] as const) {
      const out = (side ? 1 : -1) * (side === this.busy ? busy * 0.6 : arms), back = side === this.busy ? busy * 0.5 : arms * 0.2, i = turnOf(ARM[side]), k = turnOf(ARM[side] + 1);
      // Around the shoulder, out to the side and back, seen from the chest
      qa.fromArray(p, i);
      qb.setFromAxisAngle(axis.set(0, 0, 1), out * RAD * e).multiply(qc.setFromAxisAngle(axis.set(0, side ? -1 : 1, 0), back * RAD * e));
      qc.copy(qa).invert().multiply(qb).multiply(qa).multiply(qa.fromArray(p, k)).toArray(p, k);
    }
  }
}
