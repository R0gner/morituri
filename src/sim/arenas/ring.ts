/** Places in a ring around the middle, for all arenas. */
import type { Point } from '../types';

/** far: from the middle, as a share of the width and height. turn: where the first one is. */
export const ring = ({ width, height }: { width: number; height: number }, count: number, far: number, turn: number): Point[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = turn + (i / count) * Math.PI * 2;
    return { x: width / 2 + Math.cos(angle) * width * far, y: height / 2 + Math.sin(angle) * height * far };
  });

/** Everybody rises between a box that opens early and one that opens later. The middle one comes first. */
export const places = (size: { width: number; height: number }, people: number): { places: Point[]; boxes: Point[] } =>
  ({ places: ring(size, people, 0.36, Math.PI / people), boxes: [{ x: size.width / 2, y: size.height / 2 }, ...ring(size, people, 0.18, 0)] });
