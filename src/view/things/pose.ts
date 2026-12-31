/**
 * Where a thing is and how it is turned, as a matrix in the space of the picture. Only numbers: no scene, no memory.
 * Weapons lie on their flat side with the edge ahead of the turn, shields with the face up.
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { WeaponKind } from '../../sim';
import { isShield, SHAPES } from './kinds';

export interface Pose {
  x: number; y: number; z: number;                  // of the pivot, in the space of the picture
  angle: number;                                    // of the rules: where the point is
  pitch: number;                                    // the point goes down
  roll: number;                                     // the edge goes down
  pivot: number;                                    // metres from the grip towards the point
}

const basis = (x: Vector3, y: Vector3, z: Vector3): Quaternion => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
/** The point of the model along x, its flat side or its face up */
const FLAT = basis(v(0, 0, 1), v(1, 0, 0), v(0, 1, 0)), FACE_UP = basis(v(0, 0, -1), v(1, 0, 0), v(0, -1, 0));
const euler = new Euler(), turned = new Quaternion(), place = new Vector3(), one = v(1, 1, 1), shift = new Matrix4();

export function matrixOf(kind: WeaponKind, p: Pose, out: Matrix4): Matrix4 {
  turned.setFromEuler(euler.set(p.roll, -p.angle, -p.pitch, 'YZX')).multiply(isShield(kind) ? FACE_UP : FLAT);
  return out.compose(place.set(p.x, p.y, p.z), turned, one).multiply(shift.makeTranslation(0, -p.pivot, 0));
}

/** Always the same number from 0 to 1 for the same thing. `which`: another one of it. */
export function lot(id: number, which: number): number {
  const s = Math.sin(id * 127.1 + which * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** How it lies on the sand: each a little differently */
export function lying(kind: WeaponKind, id: number, out: Pose): Pose {
  const { lift, pitch, roll, tip, pommel } = SHAPES[kind];
  if (kind === 'stone') return Object.assign(out, { y: lift, pitch: lot(id, 1) * 6, roll: lot(id, 2) * 6, pivot: 0 });
  // A shield leans to any side, everything else goes down with its point and its edge
  const way = isShield(kind) ? 2 * lot(id, 1) - 1 : 0.7 + 0.6 * lot(id, 1), side = isShield(kind) ? 2 * lot(id, 2) - 1 : 0.4 + lot(id, 2);
  return Object.assign(out, { y: lift, pitch: pitch * way, roll: roll * side, pivot: isShield(kind) ? 0 : (tip + pommel) / 2 });
}

/**
 * On the platform of a lift, that is 0,0,0: its lower end to the left, the higher one on the rest. Whatever is longer than the hole (`half` of
 * it) stands up in the shaft as steeply as it has to, so its point is in the light first, and lies down while the last bit is pulled up.
 * settled: 1 it has slid back to the middle, where the rules have it.
 */
export function lifted(kind: WeaponKind, rest: { x: number; high: number }, half: number, deep: number, settled: number, out: Pose): Pose {
  const { tip, pommel, lift } = SHAPES[kind], long = tip - pommel, low = mix(Math.max(-half, -long / 2), -long / 2, settled);
  const steep = Math.max(Math.atan2(rest.high, rest.x - low), Math.min(Math.atan2(deep, half * 2), long > half * 2 ? Math.acos((half * 2) / long) : 0));
  return Object.assign(out, { x: low, y: lift, z: 0, angle: 0, pitch: -steep, roll: 0, pivot: pommel });
}

/** From the air to the ground. `left`: 1 it has just stopped flying, 0 it lies. It tumbles once around itself. flew: how a stone was turned when it stopped, it goes on from there. */
export function falling(kind: WeaponKind, id: number, height: number, left: number, out: Pose, flew = { pitch: 0, roll: 0 }): Pose {
  lying(kind, id, out);
  const down = 1 - left, tumble = Math.PI * 2 * left * left * (3 - 2 * left);
  out.y += height;
  out.pitch = mix(out.pitch, flew.pitch, left) + Math.sin(left * Math.PI) * 0.35;
  out.roll = kind === 'stone' ? mix(out.roll, flew.roll, left) + tumble : mix(0, out.roll, down) - tumble;
  out.pivot = mix(out.pivot, SHAPES[kind].pivot, left);
  return out;
}

/**
 * Off a body that gives way. In the rules it is stopped a little in front of the body and goes on slowly: here it is at the skin at once,
 * jumps back and up from there, and comes down where they say. way: where it flew to, done: 0 at the hit, 1 it lies.
 */
export function bounced(kind: WeaponKind, angle: number, way: number, done: number, out: Pose): void {
  const { tip, pommel, pivot } = SHAPES[kind], c = Math.cos(angle - way), reach = isShield(kind) || kind === 'stone' ? tip : Math.max((tip - pivot) * c, (pommel - pivot) * c), gap = Math.max(0, (kind === 'stone' ? 0.48 : TO_SKIN) - reach);
  const far = gap * (1 - done) - 0.2 * Math.sin(done * Math.PI);
  out.x += Math.cos(way) * far;
  out.z += Math.sin(way) * far;
  out.y += 0.3 * Math.sin(Math.max(0, (done - 0.08) / 0.92) * Math.PI);
}
/** From where the rules stop it to the skin. A stone is small and meets the middle of the chest. */
const TO_SKIN = 0.36;

/** What has just stuck trembles: a small angle, soon over. often: times a second, a long handle in a wall is slower */
export const tremble = (seconds: number, often = 13): number => seconds < 0 || seconds > 0.9 ? 0 : 0.13 * Math.exp(-seconds / 0.16) * Math.sin(seconds * Math.PI * 2 * often);
