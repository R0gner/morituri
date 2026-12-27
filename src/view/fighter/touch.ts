/** Where a weapon is in a pose, seen from above: for the moment in which it meets somebody, and for the test that compares it with the rules */
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { HandSide, WeaponKind } from '../../sim';
import { ARM, OFFSETS, PARENTS } from './bones';
import { turnOf, type Pose } from './pose';

type Spot3 = readonly [number, number, number];
/** Along the blade from the hand to its point, seen from the grip. The point is that of the model, a test compares them. */
const blade = (tip: number, ...more: Spot3[]): Spot3[] => [...[0, 0.25, 0.5, 0.75, 1].map((part): Spot3 => [0, tip * part, 0]), ...more];
const disc = (wide: number, high: number): Spot3[] => [[0, 0, 0], [wide, 0, 0], [-wide, 0, 0], [0, high, 0], [0, -high, 0]];
/** What of a weapon hits */
export const HITS: Readonly<Record<WeaponKind | 'fist', readonly Spot3[]>> = {
  sword: blade(0.69), axe: blade(0.52, [0.25, 0.42, 0]), spear: blade(0.98), greatsword: blade(1.12), halberd: blade(1.6, [0.34, 1.15, 0]), longSpear: blade(1.7),
  stone: [[0, 0, 0], [0.12, 0, 0]], roundShield: disc(0.38, 0.38), largeShield: disc(0.31, 0.53), fist: [[0, 0, 0], [0.06, 0, 0]],
};

const turn = new Quaternion(), part = new Quaternion(), at = new Vector3(), step = new Vector3(), hand = new Matrix4(), ONE = new Vector3(1, 1, 1);
const WAY = [0, 1].map((side) => { const way: number[] = []; for (let i = ARM[side]! + 3; i >= 0; i = PARENTS[i]!) way.unshift(i); return way; });
/** The hand joint of a pose, seen from the body */
export function handIn(pose: Pose, side: HandSide): Matrix4 {
  turn.identity();
  for (const i of WAY[side]!) {
    if (i) at.add(step.copy(OFFSETS[i]!).applyQuaternion(turn)); else at.fromArray(pose, 0);
    turn.multiply(part.fromArray(pose, turnOf(i)));
  }
  return hand.compose(at, turn, ONE);
}
