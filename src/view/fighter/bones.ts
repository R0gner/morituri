/**
 * The skeleton of public/models/fighter.glb: 22 joints and where they are while the arms are stretched out to the sides. Written
 * down here, because movements are worked out from it before the model is there. A test compares both.
 * The figure looks along -Z: x to its right, y up.
 */
import { MathUtils, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { HandSide } from '../../sim';

const RAD = MathUtils.DEG2RAD;

/** name, parent, place. Parents come first. Arms and legs: left, then right. */
const JOINTS: readonly (readonly [string, number, number, number, number])[] = [
  ['pelvis', -1, 0, 0.949, 0.043], ['spine_01', 0, 0, 1.072, 0.007], ['spine_02', 1, 0, 1.178, -0.004], ['spine_03', 2, 0, 1.311, -0.007],
  ['neck_01', 3, 0, 1.520, 0.041], ['Head', 4, 0, 1.600, 0.017],
  ['clavicle_l', 3, -0.031, 1.495, -0.033], ['upperarm_l', 6, -0.212, 1.456, 0.065], ['lowerarm_l', 7, -0.463, 1.456, 0.073], ['hand_l', 8, -0.706, 1.456, 0.065],
  ['clavicle_r', 3, 0.031, 1.495, -0.033], ['upperarm_r', 10, 0.212, 1.456, 0.065], ['lowerarm_r', 11, 0.463, 1.456, 0.073], ['hand_r', 12, 0.706, 1.456, 0.065],
  ['thigh_l', 0, -0.114, 0.971, 0.036], ['calf_l', 14, -0.114, 0.542, 0.036], ['foot_l', 15, -0.114, 0.086, 0.088], ['ball_l', 16, -0.114, 0.015, -0.055],
  ['thigh_r', 0, 0.114, 0.971, 0.036], ['calf_r', 18, 0.114, 0.542, 0.036], ['foot_r', 19, 0.114, 0.086, 0.088], ['ball_r', 20, 0.114, 0.015, -0.055],
];
export const NAMES = JOINTS.map(([name]) => name);
export const PARENTS = JOINTS.map(([, parent]) => parent);
export const RESTS = JOINTS.map(([, , x, y, z]) => new Vector3(x, y, z));
/** From the parent to the joint */
export const OFFSETS = RESTS.map((p, i) => (PARENTS[i]! < 0 ? p.clone() : p.clone().sub(RESTS[PARENTS[i]!]!)));

/** One more, which the model does not have: where the pelvis is, and it swings. See model.ts. */
export const SKIRT = JOINTS.length;
export const PELVIS = 0, CHEST = 3, HEAD = 5;
/** The first joint of an arm and of a leg */
export const ARM = [6, 10] as const, LEG = [14, 18] as const;

/** Right, forward, up: how all movements are written */
export const at = (right: number, forward: number, up: number): Vector3 => new Vector3(right, up, -forward);

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), part = new Quaternion();
/** Degrees. yaw: to the left, pitch: leans forward, roll: leans to the right */
export function turned(yaw: number, pitch = 0, roll = 0, out = new Quaternion()): Quaternion {
  return out.setFromAxisAngle(Y, yaw * RAD).multiply(part.setFromAxisAngle(X, -pitch * RAD)).multiply(part.setFromAxisAngle(Z, -roll * RAD));
}

/** A frame whose Y goes along `up`, and whose X goes along `to` as nearly as possible */
export function frame(up: Vector3, to: Vector3, out = new Matrix4()): Matrix4 {
  const y = up.clone().normalize(), z = to.clone().cross(y).normalize(), x = y.clone().cross(z);
  return out.makeBasis(x, y, z);
}

/**
 * Where a handle lies in the fist, while the arm is stretched out to the side: Y along the handle towards the thumb, X away from
 * the wrist. tilt: how far the handle leans towards the fingers, in degrees.
 */
export function gripAt(side: HandSide, tilt: number): Matrix4 {
  const s = side ? 1 : -1, a = tilt * RAD;
  return frame(new Vector3(s * Math.sin(a), 0, -Math.cos(a)), new Vector3(s * Math.cos(a), 0, Math.sin(a))).setPosition(s * 0.794, 1.424, 0.057);
}
