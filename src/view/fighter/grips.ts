/** Where a thing sits in the fist */
import { Matrix4, Vector3 } from 'three/webgpu';
import type { HandSide, WeaponKind } from '../../sim';
import { ARM, gripAt, RESTS } from './bones';
import { MOVES } from './moves';

const grips = new Map<string, Matrix4>();
/** From the hand joint to the thing: its grip at 0,0,0, a blade along +Y with the edge along +X, a shield with its face along -Z */
export function gripOf(kind: WeaponKind | null, side: HandSide): Matrix4 {
  const key = `${kind} ${side}`, there = grips.get(key);
  if (there) return there;
  const m = new Matrix4().makeTranslation(RESTS[ARM[side] + 3]!.clone().negate()).multiply(gripAt(side, kind ? MOVES[kind].tilt : 22)), handle = kind && MOVES[kind].handle;
  if (handle) {
    // Seen from the handle: Y towards the thumb, X where the face looks
    const up = handle === 'up' ? new Vector3(0, 1, 0) : new Vector3(0, 0, side ? 1 : -1), back = new Vector3(-1, 0, 0);
    m.multiply(new Matrix4().makeBasis(up.clone().cross(back), up, back));
  }
  grips.set(key, m);
  return m;
}
