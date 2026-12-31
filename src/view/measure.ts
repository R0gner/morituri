/** Where things would be on the screen, from the same camera, without anything being drawn. For tests on machines without a graphics chip. */
import { Vector3 } from 'three/webgpu';
import type { Arena, Part } from '../sim';
import { below, Eye, type Picture } from './camera';

/** place: where it would be drawn, else the whole window */
export function createMeasure(place?: HTMLElement): Part & { spot(x: number, y: number, height?: number): { x: number; y: number }; place(x: number, y: number, height?: number): { x: number; y: number } | null } {
  const eye = new Eye(), at = new Vector3();
  let arena: Arena | null = null;
  const fit = (on: Arena): Picture => {
    const { left, top, width, height } = place?.getBoundingClientRect() ?? { left: 0, top: 0, width: innerWidth, height: innerHeight }, box = eye.fit(on, width, height);
    return { ...box, left: left + box.left, top: top + box.top };
  };
  return {
    begin(world) { ({ arena } = world); },
    show() {},
    spot(x, y, height = 0) {
      const { left, top, width, height: high } = fit(arena!);
      eye.next(0, false);
      at.set(x - arena!.width / 2, height, y - arena!.height / 2).project(eye.camera);
      return { x: left + ((at.x + 1) / 2) * width, y: top + ((1 - at.y) / 2) * high };
    },
    place(x, y, height = 0) {
      if (!arena) return null;
      const { left, top, width, height: high } = fit(arena);
      eye.next(0, false);
      return below(eye.camera, arena, ((x - left) / width) * 2 - 1, 1 - ((y - top) / high) * 2, height);
    },
  };
}
