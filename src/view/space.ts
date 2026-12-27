/** From the rules (x to the right, y down the screen, angles clockwise) to three.js (x, z, y up). The middle of the arena is 0,0,0. */
import type { Object3D } from 'three/webgpu';
import { turnTo, wrapDeltaIn, type Arena } from '../sim';

type Pose = { x: number; y: number; angle: number };

/** Between where it was and where it is, the short way around the edge. x and y may lie a little outside of the arena. */
export function blended(arena: Arena, before: Pose | undefined, now: Pose, blend: number): Pose {
  if (!before) return now;
  const [dx, dy] = wrapDeltaIn(arena, now.x - before.x, now.y - before.y), rest = 1 - blend;
  return { x: now.x - dx * rest, y: now.y - dy * rest, angle: now.angle - turnTo(before.angle, now.angle) * rest };
}

/** Puts something there that looks along -Z, like all models */
export function put(object: Object3D, arena: Arena, { x, y, angle }: Pose, height = 0): void {
  object.position.set(x - arena.width / 2, height, y - arena.height / 2);
  object.rotation.y = -angle - Math.PI / 2;
}
