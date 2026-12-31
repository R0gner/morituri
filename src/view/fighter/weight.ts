/**
 * A body has weight. Whatever comes as a surprise (a blow that is stopped in the middle, somebody who runs into it) wants hip and trunk
 * somewhere else from one picture to the next. What is more than a strong blow does by itself is made up for softly, everything else
 * is there at once: so no strike gets slower, and nobody is suddenly half a metre further.
 */
import { Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, OFFSETS } from './bones';
import { turnOf, type Pose } from './pose';

/** What is quicker than that is too much. Metres per second for the hip, radians per second for the trunk. Who sees early enough whom their blow will meet may go so much quicker to get there. */
const HIP = 7, LEAN = 10, STRONG = 1.7;
/** It is there within about so many seconds */
const WITHIN = 0.05;
/** Whoever is stopped on their feet goes on for about so many seconds as quickly as they were */
const SWINGS_ON = 0.03;
/** Only who is on their feet leans */
const STANDS = new Set(['free', 'strike', 'throw', 'raise', 'stagger']);

/** One of the two: where it was wanted in the last picture, and how much is still missing */
class Late {
  readonly owes = new Vector3();
  private readonly was = new Vector3();
  private readonly seen = new Vector3();
  private readonly quick = new Vector3();           // of what was seen, per second
  private readonly rush = new Vector3();            // what is left of it since the last movement began
  private known = false;
  forget(): void { this.known = false; for (const v of [this.owes, this.quick, this.rush]) v.set(0, 0, 0); }
  /** The pose that was seen is where the next movement begins, so nothing is missing any more */
  begin(goesOn: boolean): void { this.was.sub(this.owes); this.owes.set(0, 0, 0); if (goesOn) this.rush.copy(this.quick); else this.rush.set(0, 0, 0); }
  /** The same for a body that looks so much further to the left */
  spin(angle: number): void { for (const v of [this.was, this.owes, this.seen, this.quick, this.rush]) v.applyAxisAngle(UP, angle); }
  next(wanted: Vector3, most: number, seconds: number): Vector3 {
    way.subVectors(wanted, this.was);
    const far = way.length();
    if (this.known && far > most) this.owes.addScaledVector(way, 1 - most / far);
    this.owes.addScaledVector(this.rush, -seconds);
    this.rush.multiplyScalar(Math.exp(-seconds / SWINGS_ON));
    this.owes.multiplyScalar(Math.exp(-seconds / WITHIN));
    this.was.copy(wanted);
    way.copy(this.seen);
    this.seen.subVectors(wanted, this.owes);
    if (this.known && seconds > 0) this.quick.subVectors(this.seen, way).divideScalar(seconds);
    this.known = true;
    return this.owes;
  }
}
const UP = new Vector3(0, 1, 0), way = new Vector3(), hip = new Vector3(), trunk = new Vector3(), seen = new Vector3(), q = new Quaternion(), turn = new Quaternion(), back = new Quaternion(), eyes = new Quaternion();

export class Weight {
  private readonly hip = new Late();
  private readonly lean = new Late();
  /** Another movement begins. state: of the one that ends */
  begin(state: string): void { const stands = STANDS.has(state); this.hip.begin(stands); this.lean.begin(stands); }
  /** As `spin` in pose.ts */
  spin(angle: number): void { this.hip.spin(angle); this.lean.spin(angle); }
  /** Changes hip and trunk of this pose, which is where the movement wants them */
  next(p: Pose, state: string, seconds: number, strong: boolean): void {
    const most = seconds * (strong ? STRONG : 1);
    hip.set(p[0]!, p[1]!, p[2]!).sub(this.hip.next(hip, HIP * most, seconds)).toArray(p, 0);
    if (!STANDS.has(state)) { this.lean.forget(); return; }
    // From the hip to the neck, along whatever the spine does
    turn.fromArray(p, turnOf(0));
    trunk.set(0, 0, 0);
    for (let j = 1; j <= CHEST; j++) { trunk.add(way.copy(OFFSETS[j]!).applyQuaternion(turn)); turn.multiply(q.fromArray(p, turnOf(j))); }
    trunk.add(way.copy(OFFSETS[CHEST + 1]!).applyQuaternion(turn)).normalize();
    const owes = this.lean.next(trunk, LEAN * most, seconds);
    if (owes.lengthSq() < 1e-8) return;
    q.setFromUnitVectors(trunk, seen.copy(trunk).sub(owes).normalize());
    // The eyes stay where they look
    const neck = turn.multiply(back.fromArray(p, turnOf(HEAD - 1)));
    eyes.copy(neck).invert().multiply(back.copy(q).invert()).multiply(neck).multiply(back.fromArray(p, turnOf(HEAD))).toArray(p, turnOf(HEAD));
    q.multiply(back.fromArray(p, turnOf(0))).toArray(p, turnOf(0));
  }
}
