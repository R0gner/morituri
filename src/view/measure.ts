/** Where things would be on the screen, from the same camera, without anything being drawn. For tests on machines without a graphics chip. */
import { Vector3 } from 'three/webgpu';
import type { Arena, Part } from '../sim';
import { below, Eye, pictureIn } from './camera';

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
      const { left, top, width, height: high } = pictureIn(arena!, innerWidth, innerHeight);
      return { x: left + ((at.x + 1) / 2) * width, y: top + ((1 - at.y) / 2) * high };
    },
    place(x, y, height = 0) {
      if (!arena) return null;
      eye.fit(arena, innerWidth, innerHeight);
      eye.next(0, false);
      const { left, top, width, height: high } = pictureIn(arena, innerWidth, innerHeight);
      return below(eye.camera, arena, ((x - left) / width) * 2 - 1, 1 - ((y - top) / high) * 2, height);
    },
  };
}
