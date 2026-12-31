/**
 * Simple shapes around bones, blades and shields, a little thinner than what is seen: with them whatever is held makes way for the
 * body while playing (room.ts), and tools/moves.ts looks for what is still in each other.
 */
import { Matrix4, Vector3 } from 'three/webgpu';
import { WEAPON_KINDS, type WeaponKind } from '../../sim';
import { isShield, SHAPES } from '../things/kinds';
import { NAMES, RESTS } from './bones';
import { HITS } from './touch';

type Spot = readonly [number, number, number];
/** A round stick along a bone. from, to: where in the rest, arms out to the sides. */
export interface Stick { name: string; joint: number; a: Vector3; b: Vector3; r: number; from: Vector3; to: Vector3 }
const stick = (name: string, joint: string, from: Spot, to: Spot, r: number): Stick => {
  const i = NAMES.indexOf(joint), rest = RESTS[i]!;
  return { name, joint: i, r, from: new Vector3(...from).sub(rest), to: new Vector3(...to).sub(rest), a: new Vector3(), b: new Vector3() };
};
export const BODY: readonly Stick[] = [
  stick('hip', 'pelvis', [-0.07, 0.97, 0.03], [0.07, 0.97, 0.03], 0.095), stick('belly', 'spine_02', [-0.05, 1.15, 0], [0.05, 1.15, 0], 0.095),
  stick('chest', 'spine_03', [-0.085, 1.36, 0.02], [0.085, 1.36, 0.02], 0.115), stick('head', 'Head', [0, 1.65, -0.005], [0, 1.74, 0], 0.085),
  ...([['l', -1], ['r', 1]] as const).flatMap(([x, s]) => [
    stick(`thigh ${x}`, `thigh_${x}`, [s * 0.114, 0.84, 0.03], [s * 0.114, 0.57, 0.036], 0.064), stick(`shin ${x}`, `calf_${x}`, [s * 0.12, 0.49, 0.06], [s * 0.12, 0.13, 0.085], 0.048),
    stick(`foot ${x}`, `foot_${x}`, [s * 0.12, 0.028, 0.105], [s * 0.128, 0.028, -0.055], 0.028), stick(`toes ${x}`, `ball_${x}`, [s * 0.128, 0.022, -0.06], [s * 0.128, 0.018, -0.12], 0.018),
    stick(`upper arm ${x}`, `upperarm_${x}`, [s * 0.33, 1.445, 0.075], [s * 0.45, 1.45, 0.075], 0.046), stick(`lower arm ${x}`, `lowerarm_${x}`, [s * 0.48, 1.45, 0.08], [s * 0.68, 1.455, 0.068], 0.036),
    stick(`hand ${x}`, `hand_${x}`, [s * 0.73, 1.45, 0.058], [s * 0.81, 1.435, 0.058], 0.03),
  ]),
];
/** What everybody wears on it: without brim and crest, which an arm may touch */
export const HELMET: Stick = stick('helmet', 'Head', [0, 1.625, -0.01], [0, 1.74, 0.01], 0.125);
/** Shafts and blades, seen from the grip */
export interface Rod { a: Vector3; b: Vector3; r: number }
const rod = (a: Spot, b: Spot, r = 0.014): Rod => ({ a: new Vector3(...a), b: new Vector3(...b), r });
function rodsOf(kind: WeaponKind, own: boolean): Rod[] {
  const { tip, pommel } = SHAPES[kind], side = HITS[kind].find(([x]) => x > 0.2), near = 0.15, head = side ? [rod([0, side[1], 0], side)] : [];
  if (kind === 'stone') return own ? [] : [rod([0, 0, 0], [0.02, 0, 0], 0.09)];
  // The arm that holds it is only touched by what is further away than the fist
  if (own) return [rod([0, near, 0], [0, tip, 0]), ...(pommel < -near ? [rod([0, -near, 0], [0, pommel, 0])] : []), ...head];
  return [rod([0, pommel, 0], [0, tip, 0]), ...head];
}
export const RODS = Object.fromEntries(WEAPON_KINDS.map((k) => [k, isShield(k) ? [[], []] : [rodsOf(k, false), rodsOf(k, true)]])) as unknown as Record<WeaponKind, [Rod[], Rod[]]>;
/** The board of a shield: how far it goes to the side, up, and where it is in front of the grip */
export const BOARD = { roundShield: { wide: 0.35, high: 0.35, z: -0.07 }, largeShield: { wide: 0.29, high: 0.5, z: -0.07 } } as const;

const u = new Vector3(), v = new Vector3(), w = new Vector3();
/** Of the last two that apart() has looked at: where on each of them they are nearest, 0 to 1, and from the second one to the first */
export const nearest = { first: 0, second: 0, way: new Vector3() };
/** How far two lines from end to end are apart */
export function apart(p1: Vector3, q1: Vector3, p2: Vector3, q2: Vector3): number {
  u.subVectors(q1, p1); v.subVectors(q2, p2); w.subVectors(p1, p2);
  const a = u.dot(u), e = v.dot(v), f = v.dot(w), c = u.dot(w), b = u.dot(v), n = a * e - b * b;
  let s = n > 1e-9 ? in01((b * f - c * e) / n) : 0, t = (b * s + f) / e;
  if (t !== in01(t)) { t = in01(t); s = in01((b * t - c) / a); }
  nearest.first = s;
  nearest.second = t;
  return nearest.way.copy(w).addScaledVector(u, s).addScaledVector(v, -t).length();
}
const in01 = (x: number): number => Math.max(0, Math.min(1, x));
const inverse = new Matrix4(), p1 = new Vector3(), p2 = new Vector3();
/** How deep a stick is in the board of a shield */
export function inBoard(kind: 'roundShield' | 'largeShield', hand: Matrix4, s: Stick): number {
  const { wide, high, z } = BOARD[kind];
  inverse.copy(hand).invert();
  let deep = 0;
  p1.copy(s.a).applyMatrix4(inverse);
  p2.copy(s.b).applyMatrix4(inverse);
  for (let i = 0; i <= 6; i++) {
    u.lerpVectors(p1, p2, i / 6);
    if ((u.x / wide) ** 2 + (u.y / high) ** 2 < 1) deep = Math.max(deep, s.r + 0.01 - Math.abs(u.z - z));
  }
  return deep;
}

