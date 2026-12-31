/**
 * Whatever two movements are put together: no arm and no weapon goes through the own body. Hand, lower arm and what is held are moved
 * out of trunk, head and legs, as little as it takes, and the arm follows. For every picture, so it has to be cheap.
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { WEAPONS, type Fighter, type HandSide, type WeaponKind } from '../../sim';
import { ARM, CHEST, LEG, OFFSETS, PARENTS } from './bones';
import { gripOf } from './grips';
import { mixArm, newPose, turnOf, type Clip, type Pose } from './pose';
import { regrip, type Before } from './solve';
import { apart, BOARD, BODY, nearest, RODS, type Stick } from './shapes';

const SIDES: readonly HandSide[] = [0, 1], clamp = MathUtils.clamp;
/** What arms make way for, and the parts of each arm: upper arm, lower arm, hand */
const OBSTACLES = BODY.filter((s) => !/arm|hand|toes/.test(s.name)), PARTS = ['l', 'r'].map((x) => BODY.filter((s) => s.name.endsWith(` ${x}`) && /arm|hand/.test(s.name)));
/** The upper arm only makes way for these: it lies beside the chest */
const UPPER_TOO = OBSTACLES.map((s) => s.name === 'belly' || s.name.startsWith('thigh'));
const long = (s: Stick): number => s.from.distanceTo(s.to) / 2 + s.r, FAR = new Map(BODY.map((s) => [s, long(s)])), WIDE = OBSTACLES.map(long);
/** Most are far away from each other: that is quickly seen */
const middle = OBSTACLES.map(() => new Vector3()), here = new Vector3();
const UPPER = OFFSETS[ARM[0] + 2]!.length(), LOWER = OFFSETS[ARM[0] + 3]!.length();
/** Metres: so far something may be in the other, that is only flesh. How far a hand gives way at most, and how quickly, m/s. */
const SOFT = 0.004, MOST = 0.34, QUICK = 4.5, TIMES = 3;
/** What is in the way changes from one picture to the next while somebody rolls: a hand comes nearer to where it should be by such a part each second, and does not shake. Otherwise, and with a stone, which is as thick as a thigh, it is there at once. */
const SOFTLY = 40;

const from = new Vector3(), to = new Vector3(), push = new Vector3(), way = new Vector3(), side3 = new Vector3(), old = new Vector3(), now = new Vector3(), q = new Quaternion(), hand = new Matrix4(), ONE = new Vector3(1, 1, 1), inverse = new Matrix4();
/** Who walks turns in the hip with every step, and a large shield is in the way of a shoulder again and again: an arm makes way by such a part each second, and comes back even slower */
const AWAY = 75, BACK = 10, SOFT_IN = { roll: 1, free: 1 };
/** A stick where its joint is */
export function put(s: Stick, places: readonly Vector3[], turns: readonly Quaternion[]): void {
  s.a.copy(s.from).applyQuaternion(turns[s.joint]!).add(places[s.joint]!);
  s.b.copy(s.to).applyQuaternion(turns[s.joint]!).add(places[s.joint]!);
}

type Holds = readonly [WeaponKind | null, WeaponKind | null];
export class Room {
  /** How far each hand is out of the way now, and each elbow */
  private readonly hands = [new Vector3(), new Vector3()];
  private readonly around: [number, number] = [0, 0];
  private readonly elbows = [new Vector3(), new Vector3()];

  /** places, turns: of all joints, in the arena. The ones of the arms are changed. grips: from the hand joint to the thing. busy: what this one
   *  holds is in whoever it has met just now: the hand only makes way for the sand, and the elbow for the body. */
  make(f: Fighter, places: readonly Vector3[], turns: readonly Quaternion[], grips: readonly [Matrix4, Matrix4], sand: number, seconds: number, busy: HandSide | null): void {
    const right = f.holds[1], two = !!right && WEAPONS[right].hands === 2;
    OBSTACLES.forEach((s, i) => { put(s, places, turns); middle[i]!.addVectors(s.a, s.b).multiplyScalar(0.5); });
    for (const side of two ? [1 as const] : SIDES) {
      const { shift: wanted, up, bends } = wants(f.holds, side, two, places, turns, grips, sand, side === busy, TIMES);
      for (const one of two ? SIDES : [side]) {
        const most = seconds > 0 ? QUICK * seconds : 9, soft = (wanted: Vector3, now: Vector3): number => (seconds > 0 && f.holds[one] !== 'stone' && f.state in SOFT_IN ? 1 - Math.exp(-(f.state === 'roll' ? SOFTLY : wanted.lengthSq() < now.lengthSq() ? BACK : AWAY) * seconds) : 1);
        this.hands[one]!.add(way.subVectors(wanted, this.hands[one]!).multiplyScalar(soft(wanted, this.hands[one]!)).clampLength(0, most));
        // Whatever comes down on the sand is never in it, however quick it is
        if (f.state === 'strike' && up > this.hands[one]!.y) this.hands[one]!.y = up;
        this.elbows[one]!.add(way.subVectors(bends[one], this.elbows[one]!).multiplyScalar(soft(bends[one], this.elbows[one]!)).clampLength(0, most));
      }
    }
    for (const side of SIDES) {
      if (this.hands[side]!.lengthSq() + this.elbows[side]!.lengthSq() + Math.abs(this.around[side]!) < 1e-7) continue;
      this.around[side] = reach(side, places, turns, this.hands[side]!, this.elbows[side]!, this.around[side]!, seconds > 0 ? AROUND * seconds : 9);
    }
  }
}

let raised = 0;
/** up: how much of it is because of the sand */
interface Wanted { shift: Vector3; up: number; bends: readonly [Vector3, Vector3] }
/** How far a hand has to go so that it and what it holds are out of everything, and the elbows */
function wants(holds: Holds, side: HandSide, two: boolean, places: readonly Vector3[], turns: readonly Quaternion[], grips: readonly [Matrix4, Matrix4], sand: number, busy: boolean, times: number): Wanted {
  const shift = new Vector3(), bends = [new Vector3(), new Vector3()] as const;
  raised = 0;
  for (let again = 0; again < times; again++) if (!pushed(holds, side, two, places, turns, grips, sand, shift, bends, busy)) break;
  shift.clampLength(0, MOST);
  return { shift, up: Math.min(raised, MOST), bends };
}
/** Whether anything was in the way. shift: of the hand and what it holds, bend: of the elbow. */
function pushed(holds: Holds, side: HandSide, two: boolean, places: readonly Vector3[], turns: readonly Quaternion[], grips: readonly [Matrix4, Matrix4], sand: number, shift: Vector3, bends: readonly [Vector3, Vector3], busy: boolean): boolean {
  let hit = false;
  const kind = holds[side], out = (deep: number, share: number, bend: Vector3 | null): void => {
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
    const wide = FAR.get(s)!;
    for (let i = 0; i < OBSTACLES.length && !(busy && hands); i++) {
      const near = wide + WIDE[i]!;
      if ((upper && !UPPER_TOO[i]) || here.distanceToSquared(middle[i]!) > near * near) continue;
      const o = OBSTACLES[i]!;
      const deep = s.r + o.r - SOFT - apart(s.a, s.b, o.a, o.b), at = nearest.first;
      if (deep > 0) out(deep, hands ? 1 : 0.25 + 0.7 * at, upper || busy || (!hands && at < 0.3) ? bend : null);
    }
    const low = hands ? sand + 0.045 - Math.min(s.a.y, s.b.y) : 0;
    if (low > 0) { shift.y += low; raised += low; hit = true; }
  }
  if (!kind) return hit;
  const joint = ARM[side] + 3;
  hand.compose(places[joint]!, turns[joint]!, ONE).multiply(grips[side]);
  if (kind === 'roundShield' || kind === 'largeShield') return (!busy && board(kind, shift)) || hit;
  for (const { a, b, r } of RODS[kind][0]) {
    from.copy(a).applyMatrix4(hand).add(shift);
    to.copy(b).applyMatrix4(hand).add(shift);
    here.addVectors(from, to).multiplyScalar(0.5);
    const half = from.distanceTo(to) / 2 + r;
    for (let i = 0; i < OBSTACLES.length && !busy; i++) {
      const near = half + WIDE[i]!;
      if (here.distanceToSquared(middle[i]!) > near * near) continue;
      const o = OBSTACLES[i]!;
      const deep = r + o.r - SOFT - apart(from, to, o.a, o.b);
      if (deep > 0) { out(deep, 1, null); from.add(push); to.add(push); }
    }
    const low = sand + 0.02 - Math.min(from.y, to.y);
    if (low > 0) { shift.y += low; raised += low; hit = true; }
  }
  return hit;
}
/** How far a shield has to go forward so that a round stick is behind it, seen from its grip. Only the piece within the rim counts, worked
 *  out from end to end: a few places along it would come in and go out one by one, and the shield would jump with each. */
export function inside(kind: 'roundShield' | 'largeShield', from: Vector3, to: Vector3, r: number): number {
  const { wide, high, z } = BOARD[kind], x = from.x / wide, y = from.y / high, dx = to.x / wide - x, dy = to.y / high - y, a = dx * dx + dy * dy, half = x * dx + y * dy, c = x * x + y * y - 1, under = half * half - a * c;
  let first = 0, last = 1;
  if (a <= 1e-9 ? c >= 0 : under <= 0) return 0;
  if (a > 1e-9) {
    const root = Math.sqrt(under);
    first = Math.max(0, (-half - root) / a);
    last = Math.min(1, (root - half) / a);
    if (first >= last) return 0;
  }
  // Whoever holds it is behind it
  const behind = from.z + (to.z - from.z) * (to.z < from.z ? last : first) - z;
  return Math.max(0, Math.min(r * 2, r + 0.01 - SOFT - behind));
}
function board(kind: 'roundShield' | 'largeShield', shift: Vector3): boolean {
  let most = 0;
  inverse.copy(hand).invert();
  for (const o of OBSTACLES) {
    from.copy(o.a).sub(shift).applyMatrix4(inverse);
    to.copy(o.b).sub(shift).applyMatrix4(inverse);
    most = Math.max(most, inside(kind, from, to, o.r));
  }
  if (most <= 0) return false;
  shift.addScaledVector(way.set(0, 0, -1).transformDirection(hand), most);
  return true;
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

// ---------------------------------------------------------------- a movement that is known in advance
/** So many pictures ahead an arm begins to make way */
const AHEAD = 7, ROUNDS = 3, EVEN = 2;
/** Metres: in a blow the weapon goes where the rules say, only so much of it is given away */
const IN_BLOW = 0.04;
const clear = new Map<Clip, Map<string, Clip>>();
/** The same movement with these in the hands, and nothing goes through trunk and head. Legs are only known while it is played. A throw lets go in the middle of the blow. again: at its end it goes on from there. */
export function cleared(clip: Clip, holds: Holds, does: 'strike' | 'throw' | null = null, again = Infinity): Clip {
  const key = `${holds} ${does}`, all = clear.get(clip) ?? new Map<string, Clip>(), there = all.get(key);
  if (there) return there;
  clear.set(clip, all);
  // Each arm only makes way for what is in its own hand: with something else in the other one it is the same again
  const arm = (side: HandSide): Clip => {
    const name = `${side} ${holds[side]} ${does}`, made = all.get(name) ?? makeWay(clip, holds, does, again, [side]);
    all.set(name, made);
    return made;
  };
  let made: Clip;
  if (clip.both) made = makeWay(clip, holds, does, again, [1]);
  else {
    const [l, r] = [arm(0), arm(1)], from = turnOf(ARM[0]);
    made = { ...clip, poses: r.poses.map((p, i) => { const q = newPose(); q.set(p); q.set(l.poses[i]!.subarray(from, from + 16), from); return q; }) };
  }
  all.set(key, made);
  return made;
}
/** sides: the hands that make way, with what they hold */
function makeWay(clip: Clip, holds: Holds, does: 'strike' | 'throw' | null, again: number, sides: readonly HandSide[]): Clip {
  const grips = [gripOf(holds[0], 0), gripOf(holds[1], 1)] as const, leaves = does === 'throw' ? (clip.marks[0] + clip.marks[1]) / 2 : Infinity;
  const poses = clip.poses.map((p) => { const q = newPose(); q.set(p); return q; });
  /** The left hand turns around the handle as its arm wants, instead of bending the wrist */
  const left = (pose: Pose, places: readonly Vector3[], turns: readonly Quaternion[], bend: Vector3, before: Before): void => {
    const a = ARM[0], held = new Matrix4().compose(places[ARM[1] + 3]!, turns[ARM[1] + 3]!, ONE).multiply(grips[1]);
    way.subVectors(places[a + 3]!, places[a + 1]!).normalize();
    push.subVectors(places[a + 2]!, places[a + 1]!).add(bend);
    before.elbow = before.bent;
    regrip(held, clip.below, places[a]!, turns[CHEST]!, push.addScaledVector(way, -push.dot(way)).clone(), before).forEach((t, k) => t.toArray(pose, turnOf(a + k)));
  };
  for (const side of sides) for (let round = 0; round < ROUNDS; round++) {
    const worlds = poses.map(worldOf), wanted = worlds.map(({ places, turns }, i) => {
      OBSTACLES.forEach((s, k) => { if (s.joint < LEG[0]) put(s, places, turns); else { s.a.set(0, 99, 0); s.b.copy(s.a); } middle[k]!.addVectors(s.a, s.b).multiplyScalar(0.5); });
      return wants(i / clip.rate < leaves ? holds : [holds[0], null], side, clip.both, places, turns, grips, 0, false, 10);
    });
    if (wanted.every(({ shift, bends }) => !shift.lengthSq() && !bends[0].lengthSq() && !bends[1].lengthSq())) break;
    for (const one of clip.both ? [1 as const, 0 as const] : [side]) {
      const ahead = does ? AHEAD : 2 * AHEAD, shifts = calm(wanted.map((w) => w.shift), ahead), bends = calm(wanted.map((w) => w.bends[one]), ahead);
      if (does === 'strike') shifts.forEach((v, i) => { const t = i / clip.rate, far = Math.max(clip.marks[0] - t, t - clip.marks[1], 0); v.clampLength(0, IN_BLOW / ROUNDS + far * 4); });
      for (const all of [shifts, bends]) meet(all, Math.round(again * clip.rate));
      let around = 0;
      const before: Before = {};
      poses.forEach((pose, i) => {
        const { places, turns } = worlds[i]!, a = ARM[one];
        if (clip.both && !one && !does) { left(pose, places, turns, bends[i]!, before); return; }
        around = reach(one, places, turns, shifts[i]!, bends[i]!, around, i ? 0.25 : 9);
        for (let j = a + 1; j < a + 4; j++) q.copy(turns[j - 1]!).invert().multiply(turns[j]!).toArray(pose, turnOf(j));
      });
    }
  }
  if (!does) {
    for (const side of clip.both ? SIDES : sides) evenly(poses, ARM[side]);
    const before: Before = {}, none = new Vector3();
    if (clip.both) for (const pose of poses) { const { places, turns } = worldOf(pose); left(pose, places, turns, none, before); }
    const goesOn = poses[Math.round(again * clip.rate)];
    if (goesOn) for (let k = 0; k < 2 * AHEAD; k++) { const p = poses[poses.length - 1 - k]!; for (const side of clip.both ? SIDES : sides) mixArm(p, p, goesOn, side, 0.5 + 0.5 * Math.cos((Math.PI * k) / (2 * AHEAD))); }
  }
  return { ...clip, poses };
}
/** Whatever is needed in one picture begins before it and ends after it, without a jump */
function calm(all: readonly Vector3[], ahead: number): Vector3[] {
  const wide = all.map((_, i) => {
    const most = new Vector3();
    for (let k = -ahead; k <= ahead; k++) {
      const v = all[i + k], w = 0.5 + 0.5 * Math.cos((Math.PI * k) / (ahead + 1));
      if (v && v.lengthSq() * w * w > most.lengthSq()) most.copy(v).multiplyScalar(w);
    }
    return most;
  });
  return wide.map((_, i) => {
    const sum = new Vector3();
    for (const [k, w] of [[-2, 0.1], [-1, 0.2], [0, 0.4], [1, 0.2], [2, 0.1]] as const) sum.addScaledVector(wide[clamp(i + k, 0, all.length - 1)]!, w);
    return sum;
  });
}
const SHARES = Array.from({ length: EVEN * 6 + 1 }, (_, m) => Math.exp(-((m - EVEN * 3) ** 2) / (2 * EVEN * EVEN)));
/** The joints of an arm take the middle of the pictures around: an elbow that has to go around something does it without a jerk */
function evenly(poses: readonly Pose[], arm: number): void {
  for (let j = arm; j < arm + 4; j++) {
    const k = turnOf(j), n = poses.length, was = new Float32Array(n * 4);
    poses.forEach((p, i) => { for (let c = 0; c < 4; c++) was[i * 4 + c] = p[k + c]!; });
    poses.forEach((pose, i) => {
      const at = i * 4;
      let x = 0, y = 0, z = 0, w = 0;
      SHARES.forEach((share, m) => {
        const o = clamp(i + m - EVEN * 3, 0, n - 1) * 4, a = was[o]!, b = was[o + 1]!, c = was[o + 2]!, d = was[o + 3]!;
        const much = a * was[at]! + b * was[at + 1]! + c * was[at + 2]! + d * was[at + 3]! < 0 ? -share : share;
        x += a * much; y += b * much; z += c * much; w += d * much;
      });
      const far = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
      pose[k] = x / far; pose[k + 1] = y / far; pose[k + 2] = z / far; pose[k + 3] = w / far;
    });
  }
}
/** The last picture is like the one it goes on with */
function meet(all: Vector3[], again: number): void {
  const to = all[again]?.clone();
  if (to) for (let k = 0; k < 2 * AHEAD; k++) all[all.length - 1 - k]!.lerp(to, 0.5 + 0.5 * Math.cos((Math.PI * k) / (2 * AHEAD)));
}
/** Places and turns of everything but the legs, seen from the body */
function worldOf(pose: ArrayLike<number>): { places: Vector3[]; turns: Quaternion[] } {
  const places: Vector3[] = [], turns: Quaternion[] = [];
  for (let i = 0; i < LEG[0]; i++) {
    const k = turnOf(i), parent = PARENTS[i]!, turn = new Quaternion(pose[k]!, pose[k + 1]!, pose[k + 2]!, pose[k + 3]!);
    turns.push(parent < 0 ? turn : turn.premultiply(turns[parent]!));
    places.push(parent < 0 ? new Vector3(pose[0]!, pose[1]!, pose[2]!) : OFFSETS[i]!.clone().applyQuaternion(turns[parent]!).add(places[parent]!));
  }
  return { places, turns };
}
