/** Where things would be on the screen, from the same camera, without anything being drawn. For tests on machines without a graphics chip. */
import { Vector3 } from 'three/webgpu';
import type { Arena, Part } from '../sim';
import { below, Eye } from './camera';

export function createMeasure(): Part & { spot(x: number, y: number, height?: number): { x: number; y: number }; place(x: number, y: number, height?: number): { x: number; y: number } | null } {
  const eye = new Eye(), at = new Vector3();
  let arena: Arena | null = null;
  return {
    begin(world) { ({ arena } = world); },
    show() {},
    spot(x, y, height = 0) {
      eye.fit(arena!, innerWidth, innerHeight);
      eye.next(0, false);
      at.set(x - arena!.width / 2, height, y - arena!.height / 2).project(eye.camera);
      return { x: ((at.x + 1) / 2) * innerWidth, y: ((1 - at.y) / 2) * innerHeight };
    },
    place(x, y, height = 0) {
      if (!arena) return null;
      eye.fit(arena, innerWidth, innerHeight);
      eye.next(0, false);
      return below(eye.camera, arena, (x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, height);
    },
  };
}
