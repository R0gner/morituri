/**
 * A thrown blade or spear that has killed is in the body. It goes in where the real body is nearest to its way, at the angle at which
 * it flew, hangs on the bone there while the body falls, and as the body comes to rest it tips to a slant: then it is seen from above,
 * and its handle is where the rules know the thing. Here is only where it is. The rules say in whom (`Thing.into`).
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { WEAPONS, type WeaponKind } from '../../sim';
import { apart, BODY, nearest } from '../fighter/shapes';
import { SHAPES } from './kinds';
import { lot, matrixOf, tremble, type Pose } from './pose';

const { clamp, lerp, smoothstep } = MathUtils, DEG = MathUtils.DEG2RAD;

/** The bones of whoever it is in, in the arena */
export interface Body { joint(i: number): Readonly<Matrix4> }

interface Goes {
  /** What of the weapon ends at the skin: metres from the middle of the handle to the side of the edge, and along it */
  side: number; along: number;
  /** How the handle stands to its way when it goes in, and how far it may be off that, in degrees */
  angle: number; off: number;
  /** How steep the handle stands in the end, from and to, in degrees */
  rests: readonly [number, number];
}
/** So deep, in metres: a point goes further in than an edge */
const point = (kind: WeaponKind, deep: number, off: number, ...rests: [number, number]): Goes => ({ side: 0, along: SHAPES[kind].tip - deep, angle: 0, off, rests });
export const GOES: Readonly<Partial<Record<WeaponKind, Goes>>> = {
  sword: point('sword', 0.21, 28, 42, 54), spear: point('spear', 0.23, 6, 38, 50), longSpear: point('longSpear', 0.24, 4, 30, 38),
  greatsword: point('greatsword', 0.24, 22, 38, 50), halberd: point('halberd', 0.24, 12, 30, 38),
  // With the edge, so its handle stands across
  axe: { side: 0.15, along: 0.4, angle: -78, off: 14, rests: [36, 50] },
};
/** Seconds from the last place in the air into the body, longer if the body is further away than it flies in them. The last kill is seen slowly, and whoever dies waits for it: see LANDS in landing.ts. */
export const GOES_IN = { there: 0.035, last: 0.06 };
/** When the falling body lets it tip, and when it stands, in seconds after the death */
const TIPS = [0.1, 0.8] as const;
/** What it can go into: the trunk, a little thicker than in shapes.ts, that is where the skin is */
const TRUNK = BODY.filter(({ name }) => ['hip', 'belly', 'chest'].includes(name)), SKIN = 1.2;

/** Where one of them is */
export interface Stuck {
  joint: number;
  /** Seen from the bone: the weapon, and the place where it went in */
  local: Matrix4;
  wound: Vector3;
  /** Where it came from: the last picture in the air */
  from: Matrix4 | null;
  began: number;
  takes: number;
  /** When whoever it is in was seen to die. -1: not yet */
  died: number;
  /** Where its handle pointed in the last picture, and when that was */
  points: Vector3 | null;
  seen: number;
  /** How far an edge has turned around the handle to stay in the body */
  rolled: number;
}

const a = new Vector3(), b = new Vector3(), p = new Vector3(), q = new Vector3(), d = new Vector3(), w = new Vector3(), out = new Vector3(), to = new Vector3(), size = new Vector3();
const m = new Matrix4(), side = new Matrix4(), qa = new Quaternion(), qb = new Quaternion(), pose: Pose = { x: 0, y: 0, z: 0, angle: 0, pitch: 0, roll: 0, pivot: 0 };
const UP = new Vector3(0, 1, 0), ABOVE = 0.05, flatly = new Vector3();
const LEGS = BODY.filter(({ name }) => /thigh|shin/.test(name));
/** So steep the handle is at most while the body still stands */
const HANGS = 14 * DEG;
/** Radians per second */
const QUICKEST = 9;
const around = (x: number): number => Math.atan2(Math.sin(x), Math.cos(x));

/** x, y, z: where it is in the air. way: where it flies to, angle: where its point is, radians of the rules. from: how it was drawn last. */
export function goesInto(kind: WeaponKind, id: number, at: { x: number; y: number; z: number; way: number; angle: number }, from: Matrix4 | null, body: Body, began: number, takes: number): Stuck {
  const goes = GOES[kind]!, joint = TRUNK.reduce((best, s) => (gap(s, at, body) < gap(best, at, body) ? s : best));
  gap(joint, at, body);
  // The nearest place on the bone, and from there to its way: never quite at the side, where it would only touch
  q.copy(a).lerp(b, lerp(nearest.second, 0.5, 0.5));
  const r = joint.r * SKIN;
  w.copy(nearest.way).clampLength(0, r * 0.5);
  w.addScaledVector(d, -Math.sqrt(r * r - w.lengthSq()) - w.dot(d)).add(q);
  const off = around(at.angle - at.way - goes.angle * DEG);
  Object.assign(pose, { x: w.x, y: w.y, z: w.z, angle: at.way + goes.angle * DEG + clamp(off, -goes.off * DEG, goes.off * DEG), pitch: (4 + 8 * lot(id, 6)) * DEG, roll: 0, pivot: goes.along });
  matrixOf(kind, pose, m).multiply(side.makeTranslation(-goes.side, 0, 0));
  const back = new Matrix4().copy(body.joint(joint.joint)).invert();
  // As quick as it flew when it begins, and no quicker around itself than it does that: arrives() slows down from there
  if (from) {
    const far = a.set(0, goes.along, 0).applyMatrix4(from).distanceTo(b.set(0, goes.along, 0).applyMatrix4(m)), turn = qa.setFromRotationMatrix(from).angleTo(qb.setFromRotationMatrix(m));
    takes = Math.max(takes, (SLOWS * far) / WEAPONS[kind].throw.speed, (SLOWS * turn) / TURNS_IN);
  }
  return { joint: joint.joint, local: back.clone().multiply(m), wound: w.clone().applyMatrix4(back), from: from?.clone() ?? null, began, takes, died: -1, points: null, seen: began, rolled: 0 };
}
/** How far its way is from a part of the body */
function gap(s: (typeof TRUNK)[number], { x, y, z, way }: { x: number; y: number; z: number; way: number }, body: Body): number {
  const bone = body.joint(s.joint);
  a.copy(s.from).applyMatrix4(bone);
  b.copy(s.to).applyMatrix4(bone);
  d.set(Math.cos(way), 0, Math.sin(way));
  return apart(p.set(x, y, z).addScaledVector(d, -2), out.set(x, y, z).addScaledVector(d, 2), a, b) - s.r;
}

/** Where it is now. x, z: the place of the rules. */
export function stuckAt(kind: WeaponKind, id: number, s: Stuck, body: Body, x: number, z: number, now: number, result: Matrix4): Matrix4 {
  const bone = body.joint(s.joint), since = now - s.began, dead = s.died < 0 ? 0 : now - s.died, goes = GOES[kind]!;
  result.multiplyMatrices(bone, s.local);
  w.copy(s.wound).applyMatrix4(bone);
  if (since < s.takes && s.from) return arrives(result, s.from, goes.along, since / s.takes);
  // From the wound to the end of the handle
  const long = out.set(0, SHAPES[kind].pommel, 0).applyMatrix4(result).sub(w).length(), tips = smoothstep(dead, ...TIPS), shakes = tremble(since - s.takes) * 0.6;
  out.divideScalar(long);
  if (dead > 0) {
    rests(goes, id, s.joint, body, x - w.x, z - w.z);
    const high = lerp(HANGS, Math.asin(to.y), tips);
    qa.identity().slerp(qb.setFromUnitVectors(out, to), tips);
    to.copy(out).applyQuaternion(qa);
    // It has a weight: the chest that bends back does not lift it high into the air
    if (Math.asin(clamp(to.y, -1, 1)) > high) to.addScaledVector(flatly, 1.6 * to.y).setY(0).normalize().multiplyScalar(Math.cos(high)).setY(Math.sin(high));
    overLegs(body, long);
  } else to.copy(out);
  // It never flips over: whatever the body does, it turns with a weight of its own
  const turn = s.points ? s.points.angleTo(to) : 0, most = QUICKEST * Math.max(0, now - s.seen);
  if (s.points && turn > most) to.copy(s.points.applyQuaternion(qa.identity().slerp(qb.setFromUnitVectors(s.points, to), most / turn)));
  (s.points ??= new Vector3()).copy(to);
  s.seen = now;
  turnAround(result, w, qb.setFromUnitVectors(out, to));
  out.copy(to);
  overSand(result, kind);
  if (goes.side) edgeIn(result, body, s, tips, most);
  if (shakes) turnAround(result, w, qa.setFromAxisAngle(p.set(-out.z, 0.3, out.x).normalize(), shakes));
  return result;
}
/** The middle of the trunk at this bone */
function middleOf(joint: number, body: Body, result: Vector3): Vector3 {
  const s = TRUNK.find((o) => o.joint === joint)!;
  return result.copy(s.from).lerp(s.to, 0.5).applyMatrix4(body.joint(joint));
}
/** Where the handle points in the end, into `to`: towards the place of the rules, x and z from the wound, each a little differently, and a little the way it does already */
function rests(goes: Goes, id: number, joint: number, body: Body, x: number, z: number): void {
  const far = Math.hypot(x, z), flat = Math.hypot(out.x, out.z);
  flatly.set(out.x, 0, out.z).multiplyScalar(0.25 / Math.max(flat, 0.25));
  if (far > 0.05) flatly.addScaledVector(p.set(x / far, 0, z / far).applyAxisAngle(UP, (lot(id, 8) - 0.5) * 30 * DEG), 1);
  // An axe in the side of whoever lies there leans away from them, not across: its handle does not go in.
  middleOf(joint, body, a).sub(w).setY(0);
  if (goes.side && a.length() > 0.04) flatly.addScaledVector(a, -11);
  flatly.normalize();
  const steep = lerp(...goes.rests, lot(id, 7)) * DEG;
  to.copy(flatly).multiplyScalar(Math.cos(steep)).setY(Math.sin(steep));
}
/** Above a leg that is up: as much steeper as it takes */
function overLegs(body: Body, long: number): void {
  for (let steep = Math.asin(clamp(to.y, -1, 1)); steep < 1.35; steep += 2 * DEG) {
    p.copy(w).addScaledVector(to, long);
    if (LEGS.every((s) => apart(w, p, a.copy(s.from).applyMatrix4(body.joint(s.joint)), b.copy(s.to).applyMatrix4(body.joint(s.joint))) > s.r + 0.03)) return;
    to.setY(0).normalize().multiplyScalar(Math.cos(steep + 2 * DEG)).setY(Math.sin(steep + 2 * DEG));
  }
}
/** A long handle does not dip into the sand while the body goes down: it turns around the wound until its end is above it. Needs w. */
function overSand(result: Matrix4, kind: WeaponKind): void {
  out.set(0, SHAPES[kind].pommel, 0).applyMatrix4(result).sub(w);
  const long = out.length(), low = (ABOVE - w.y) / long;
  out.divideScalar(long);
  if (out.y >= low) return;
  const flat = Math.sqrt(1 - Math.min(0.99, low) ** 2) / Math.max(1e-3, Math.hypot(out.x, out.z));
  turnAround(result, w, qb.setFromUnitVectors(out, to.set(out.x * flat, low, out.z * flat).normalize()));
  out.copy(to);
}
/** What went in with its edge keeps it in the body, however its handle turns: around the handle, `out`, until the edge points at the bone */
function edgeIn(result: Matrix4, body: Body, s: Stuck, much: number, most: number): void {
  middleOf(s.joint, body, a).sub(w);
  a.addScaledVector(out, -a.dot(out)).normalize();
  b.set(1, 0, 0).transformDirection(result);
  b.addScaledVector(out, -b.dot(out)).normalize();
  s.rolled += clamp(around(Math.atan2(p.crossVectors(b, a).dot(out), b.dot(a)) * much - s.rolled), -most, most);
  turnAround(result, w, qb.setFromAxisAngle(out, s.rolled));
}
/** Radians per second at most while it goes in */
const TURNS_IN = 26;
/** How it slows down inside. 1: not at all */
const SLOWS = 1.4;
/** The last bit of its way: as quick as it flew, and slower only inside */
function arrives(there: Matrix4, from: Matrix4, along: number, part: number): Matrix4 {
  const goesOn = 1 - (1 - part) ** SLOWS;
  // What goes in stays on a straight line, however it turns meanwhile
  a.set(0, along, 0).applyMatrix4(from).lerp(b.set(0, along, 0).applyMatrix4(there), goesOn);
  qa.setFromRotationMatrix(from).slerp(qb.setFromRotationMatrix(there), goesOn);
  return there.compose(a, qa, size.set(1, 1, 1)).multiply(side.makeTranslation(0, -along, 0));
}
function turnAround(matrix: Matrix4, middle: Vector3, turn: Quaternion): void {
  matrix.premultiply(side.makeTranslation(-middle.x, -middle.y, -middle.z)).premultiply(m.makeRotationFromQuaternion(turn)).premultiply(side.makeTranslation(middle.x, middle.y, middle.z));
}
