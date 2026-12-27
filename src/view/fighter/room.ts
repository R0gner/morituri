/**
 * Whatever two movements are put together: no arm and no weapon goes through the own body. Hand, lower arm and what is held are moved
 * out of trunk, head and legs, as little as it takes, and the arm follows. For every picture, so it has to be cheap.
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { WEAPONS, type Fighter, type HandSide } from '../../sim';
import { ARM, OFFSETS } from './bones';
import { apart, BOARD, BODY, nearest, RODS, type Stick } from './shapes';

const SIDES: readonly HandSide[] = [0, 1], clamp = MathUtils.clamp;
/** What arms make way for, and the parts of each arm: upper arm, lower arm, hand */
const OBSTACLES = BODY.filter((s) => !/arm|hand|toes/.test(s.name)), PARTS = ['l', 'r'].map((x) => BODY.filter((s) => s.name.endsWith(` ${x}`) && /arm|hand/.test(s.name)));
/** The upper arm only makes way for these: it lies beside the chest */
const FOR_UPPER = OBSTACLES.filter((s) => s.name === 'belly' || s.name.startsWith('thigh'));
const long = (s: Stick): number => s.from.distanceTo(s.to) / 2 + s.r, FAR = new Map(BODY.map((s) => [s, long(s)]));
/** Most are far away from each other: that is quickly seen */
const middle = OBSTACLES.map(() => new Vector3()), here = new Vector3();
const UPPER = OFFSETS[ARM[0] + 2]!.length(), LOWER = OFFSETS[ARM[0] + 3]!.length();
/** Metres: so far something may be in the other, that is only flesh. How far a hand gives way at most, and how quickly, m/s. */
const SOFT = 0.004, MOST = 0.34, QUICK = 4.5, TIMES = 3;

const from = new Vector3(), to = new Vector3(), push = new Vector3(), way = new Vector3(), side3 = new Vector3(), old = new Vector3(), now = new Vector3(), q = new Quaternion(), hand = new Matrix4(), ONE = new Vector3(1, 1, 1), inverse = new Matrix4();
/** A stick where its joint is */
export function put(s: Stick, places: readonly Vector3[], turns: readonly Quaternion[]): void {
  s.a.copy(s.from).applyQuaternion(turns[s.joint]!).add(places[s.joint]!);
  s.b.copy(s.to).applyQuaternion(turns[s.joint]!).add(places[s.joint]!);
}

export class Room {
  /** How far each hand is out of the way now, and each elbow */
  private readonly hands = [new Vector3(), new Vector3()];
  private readonly around: [number, number] = [0, 0];
  private readonly elbows = [new Vector3(), new Vector3()];

  /** places, turns: of all joints, in the arena. The ones of the arms are changed. grips: from the hand joint to the thing. busy: what this one
   *  holds is in whoever it has met just now, and only makes way for the sand. */
  make(f: Fighter, places: readonly Vector3[], turns: readonly Quaternion[], grips: readonly [Matrix4, Matrix4], sand: number, seconds: number, busy: HandSide | null): void {
    const right = f.holds[1], two = !!right && WEAPONS[right].hands === 2;
    OBSTACLES.forEach((s, i) => { put(s, places, turns); middle[i]!.addVectors(s.a, s.b).multiplyScalar(0.5); });
    for (const side of two ? [1 as const] : SIDES) {
      const wanted = now.set(0, 0, 0).clone(), bends = [new Vector3(), new Vector3()] as const;
      for (let again = 0; again < TIMES; again++) if (!this.pushed(f, side, two, places, turns, grips, sand, wanted, bends, side === busy)) break;
      wanted.clampLength(0, MOST);
      for (const one of two ? SIDES : [side]) {
        const most = seconds > 0 ? QUICK * seconds : 9;
        this.hands[one]!.add(way.subVectors(wanted, this.hands[one]!).clampLength(0, most));
        this.elbows[one]!.add(way.subVectors(bends[one], this.elbows[one]!).clampLength(0, most));
      }
    }
    for (const side of SIDES) {
      if (this.hands[side]!.lengthSq() + this.elbows[side]!.lengthSq() + Math.abs(this.around[side]!) < 1e-7) continue;
      this.around[side] = reach(side, places, turns, this.hands[side]!, this.elbows[side]!, this.around[side]!, seconds > 0 ? AROUND * seconds : 9);
    }
  }
  /** Whether anything was in the way. shift: of the hand and what it holds, bend: of the elbow. */
  private pushed(f: Fighter, side: HandSide, two: boolean, places: readonly Vector3[], turns: readonly Quaternion[], grips: readonly [Matrix4, Matrix4], sand: number, shift: Vector3, bends: readonly [Vector3, Vector3], busy: boolean): boolean {
    let hit = false;
    const kind = f.holds[side], out = (deep: number, share: number, bend: Vector3 | null): void => {
      const far = nearest.way.length() || 1;
      push.copy(nearest.way).multiplyScalar(deep / far);
      if (bend) bend.add(push); else shift.addScaledVector(push, 1 / Math.max(0.5, share));
      hit = true;
    };
    for (const one of two ? SIDES : [side]) for (let k = 0; k < 3; k++) {
      const s = PARTS[one]![k]!, upper = k === 0, hands = k === 2, bend = bends[one];
      put(s, places, turns);
      if (upper) { s.a.add(bend); s.b.add(bend); } else { s.a.addScaledVector(shift, hands ? 1 : 0.3).addScaledVector(bend, hands ? 0 : 0.8); s.b.add(shift); }
      here.addVectors(s.a, s.b).multiplyScalar(0.5);
      for (const o of busy ? [] : upper ? FOR_UPPER : OBSTACLES) {
        const near = FAR.get(s)! + FAR.get(o)!;
        if (here.distanceToSquared(middle[OBSTACLES.indexOf(o)]!) > near * near) continue;
        const deep = s.r + o.r - SOFT - apart(s.a, s.b, o.a, o.b), at = nearest.first;
        if (deep > 0) out(deep, hands ? 1 : 0.25 + 0.7 * at, upper || (!hands && at < 0.3) ? bend : null);
      }
      const low = hands ? sand + 0.045 - Math.min(s.a.y, s.b.y) : 0;
      if (low > 0) { shift.y += low; hit = true; }
    }
    if (!kind) return hit;
    const joint = ARM[side] + 3;
    hand.compose(places[joint]!, turns[joint]!, ONE).multiply(grips[side]);
    if (kind === 'roundShield' || kind === 'largeShield') return (!busy && this.board(kind, shift)) || hit;
    for (const { a, b, r } of RODS[kind][0]) {
      from.copy(a).applyMatrix4(hand).add(shift);
      to.copy(b).applyMatrix4(hand).add(shift);
      here.addVectors(from, to).multiplyScalar(0.5);
      const half = from.distanceTo(to) / 2 + r;
      for (let i = 0; i < OBSTACLES.length && !busy; i++) {
        const o = OBSTACLES[i]!, near = half + FAR.get(o)!;
        if (here.distanceToSquared(middle[i]!) > near * near) continue;
        const deep = r + o.r - SOFT - apart(from, to, o.a, o.b);
        if (deep > 0) { out(deep, 1, null); from.add(push); to.add(push); }
      }
      const low = sand + 0.02 - Math.min(from.y, to.y);
      if (low > 0) { shift.y += low; hit = true; }
    }
    return hit;
  }
  private board(kind: 'roundShield' | 'largeShield', shift: Vector3): boolean {
    const { wide, high, z } = BOARD[kind];
    let most = 0;
    inverse.copy(hand).invert();
    for (const o of OBSTACLES) {
      from.copy(o.a).sub(shift).applyMatrix4(inverse);
      to.copy(o.b).sub(shift).applyMatrix4(inverse);
      for (let i = 0; i <= 4; i++) {
        old.lerpVectors(from, to, i / 4);
        // Whoever holds it is behind it
        if ((old.x / wide) ** 2 + (old.y / high) ** 2 < 1) most = Math.max(most, Math.min(o.r * 2, o.r + 0.01 - SOFT - (old.z - z)));
      }
    }
    if (most <= 0) return false;
    shift.addScaledVector(way.set(0, 0, -1).transformDirection(hand), most);
    return true;
  }
}

/** Radians */
const MOST_AROUND = 1.6, AROUND = 14;
/** The hand goes there, turned as it was, and the arm follows. Gives how far the elbow is now around the arm, against where it was. */
function reach(side: HandSide, places: readonly Vector3[], turns: readonly Quaternion[], shift: Vector3, bend: Vector3, around: number, most: number): number {
  const j = ARM[side] + 1, shoulder = places[j]!, elbow = places[j + 1]!, wrist = places[j + 2]!;
  old.subVectors(elbow, shoulder);                  // the upper arm as it was
  side3.subVectors(wrist, elbow);                   // and the lower one
  way.copy(wrist).add(shift).sub(shoulder);
  const far = clamp(way.length(), Math.abs(UPPER - LOWER) + 0.05, (UPPER + LOWER) * 0.998);
  way.normalize();
  // The elbow stays on its side of the arm and goes around it no quicker than so
  push.copy(old).add(bend).addScaledVector(shift, 0.25);
  push.addScaledVector(way, -push.dot(way));
  now.copy(old).addScaledVector(way, -old.dot(way));
  if (now.lengthSq() < 1e-6) return around;
  now.normalize();
  const wanted = clamp(Math.atan2(from.crossVectors(now, push).dot(way), now.dot(push)), -MOST_AROUND, MOST_AROUND), turn = around + clamp(wanted - around, -most, most);
  now.applyAxisAngle(way, turn);
  const c = clamp((UPPER * UPPER + far * far - LOWER * LOWER) / (2 * UPPER * far), -1, 1);
  now.multiplyScalar(UPPER * Math.sqrt(1 - c * c)).addScaledVector(way, UPPER * c);
  turns[j]!.premultiply(q.setFromUnitVectors(old.normalize(), push.copy(now).normalize()));
  elbow.copy(shoulder).add(now);
  wrist.copy(shoulder).addScaledVector(way, far);
  turns[j + 1]!.premultiply(q.setFromUnitVectors(side3.normalize(), push.subVectors(wrist, elbow).normalize()));
  return turn;
}
