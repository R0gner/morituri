/**
 * How far the joints of a person go, in degrees. Chosen from bodies (the usual tables for what a healthy grown-up can do by themselves),
 * never from what a movement of the game happens to do. solve.ts looks with them for the elbow that is least uncomfortable, and
 * tools/movements.ts measures with them what is seen in the end.
 *
 * Everything is seen from the right side: an arm of the left one is mirrored first.
 */
import { Quaternion, Vector3 } from 'three/webgpu';
import type { HandSide } from '../../sim';

/** [height of the upper arm: 0 hanging, 90 level, 180 straight up, limit there]. In between it goes evenly. */
type Row = readonly (readonly [number, number])[];
export const PERSON = {
  /** How far the upper arm goes across to the other side, and behind the shoulders. With the arm up the head is in the way. */
  across: [[0, 42], [90, 42], [170, 14]] as Row, behind: [[0, 58], [90, 40], [170, 20]] as Row,
  /** The upper arm around itself. 0: with the elbow bent the hand is in front, plus: it turns outwards, up. Raised, all of it moves on by a quarter. */
  inwards: [[0, -95], [90, -75], [165, 25]] as Row, outwards: [[0, 75], [45, 92], [90, 100], [165, 185]] as Row,
  elbow: 150,
  /** From the thumb up: palm down, palm up */
  palmDown: 88, palmUp: 90,
  /** To the palm, to the back of the hand, to the thumb, to the little finger */
  wrist: { palm: 80, back: 70, thumb: 25, little: 40 },
  /** Metres: the wrist beyond the middle of the chest */
  reach: 0.3,
  neck: { yaw: 80, down: 60, up: 70, side: 45 },
  hip: { fore: 125, back: 30, out: 50, across: 30 },
  knee: 150,
} as const;

const RAD = 180 / Math.PI, X = new Vector3(1, 0, 0), limit = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));
export function rowAt(row: Row, up: number): number {
  let i = 0;
  while (i < row.length - 2 && up > row[i + 1]![0]) i++;
  const [a, x] = row[i]!, [b, y] = row[i + 1]!;
  return x + (y - x) * limit((up - a) / (b - a), 0, 1);
}
const asin = (v: number): number => Math.asin(limit(v, -1, 1)) * RAD;
/** Around X, -180 to 180 */
const twistOf = (q: Quaternion): number => { const a = 2 * Math.atan2(q.x, q.w) * RAD; return a > 180 ? a - 360 : a < -180 ? a + 360 : a; };
/** 1 for a bent elbow. A nearly straight one points nowhere. */
const bentEnough = (elbow: number): number => limit((elbow - 10) / 20, 0, 1);

/** Everything about an arm, in degrees. A joint that is within its limits has 0 in `over`. */
export interface Arm {
  up: number; across: number; behind: number; around: number; elbow: number; palm: number; wrist: { back: number; thumb: number };
  over: { across: number; behind: number; inwards: number; outwards: number; elbow: number; palmDown: number; palmUp: number; wristBend: number; wristSide: number };
}
const chestBack = new Quaternion(), upper = new Quaternion(), lower = new Quaternion(), hand = new Quaternion(), swing = new Quaternion(), raw = new Quaternion(), way = new Vector3();
const seen = (side: HandSide, from: Quaternion, q: Quaternion, out: Quaternion): Quaternion => { out.copy(from).multiply(q); return side ? out : out.set(out.x, -out.y, -out.z, out.w); };
/** The turns of chest, upper arm, lower arm and hand in the arena, against the arms stretched out to the sides */
export function armOver(side: HandSide, chest: Quaternion, u: Quaternion, l: Quaternion, h: Quaternion): Arm {
  chestBack.copy(chest).invert();
  seen(side, chestBack, u, upper);
  seen(side, chestBack, l, lower);
  seen(side, chestBack, h, hand);
  way.copy(X).applyQuaternion(upper);
  const up = Math.acos(limit(-way.y, -1, 1)) * RAD, across = asin(-way.x), behind = asin(way.z);
  let around = twistOf(swing.setFromUnitVectors(X, way).invert().multiply(upper));
  // Overhead it goes on beyond half a turn
  const low = rowAt(PERSON.inwards, up), high = rowAt(PERSON.outwards, up), middle = (low + high) / 2;
  if (around < middle - 180) around += 360;
  // The lower arm in the hinge, and from there the turn of the hand
  way.copy(X).applyQuaternion(lower).applyQuaternion(raw.copy(upper).invert());
  const elbow = Math.acos(limit(way.x, -1, 1)) * RAD, bent = bentEnough(elbow);
  raw.copy(upper).multiply(swing.setFromUnitVectors(X, way)).invert().multiply(hand);
  const palm = twistOf(raw);
  way.copy(X).applyQuaternion(raw).applyQuaternion(swing.setFromAxisAngle(X, -palm / RAD));
  const back = asin(way.y), thumb = asin(-way.z), w = PERSON.wrist, over = (v: number, most: number): number => Math.max(0, v - most);
  return {
    up, across, behind, around, elbow, palm, wrist: { back, thumb },
    over: {
      across: over(across, rowAt(PERSON.across, up)), behind: over(behind, rowAt(PERSON.behind, up)), inwards: over(low, around) * bent, outwards: over(around, high) * bent, elbow: over(elbow, PERSON.elbow),
      palmDown: over(-palm, PERSON.palmDown), palmUp: over(palm, PERSON.palmUp), wristBend: Math.max(over(back, w.back), over(-back, w.palm)), wristSide: Math.max(over(thumb, w.thumb), over(-thumb, w.little)),
    },
  };
}
const look = new Vector3(), top = new Vector3(), neck = new Quaternion();
/** Of the head against the chest */
export function neckOver(chest: Quaternion, head: Quaternion): { yaw: number; pitch: number; side: number } {
  neck.copy(chest).invert().multiply(head);
  look.set(0, 0, -1).applyQuaternion(neck);
  const yaw = Math.atan2(-look.x, -look.z) * RAD, pitch = asin(-look.y), { neck: n } = PERSON;
  top.set(0, 1, 0).applyQuaternion(neck);
  const side = asin(top.x * Math.cos(yaw / RAD) - top.z * Math.sin(yaw / RAD));
  return { yaw: Math.max(0, Math.abs(yaw) - n.yaw), pitch: Math.max(0, pitch - n.down, -pitch - n.up), side: Math.max(0, Math.abs(side) - n.side) };
}
