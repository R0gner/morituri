/** The Sands: all four sides open, nothing in the way. */
import { LARGE, SMALL } from '../numbers';
import type { Arena, ArenaPlan, Point } from '../types';

function arena(size: { width: number; height: number }, people: number): Arena {
  const { width, height } = size, middle = { x: width / 2, y: height / 2 };
  const ring = (count: number, far: number, turn: number): Point[] => Array.from({ length: count }, (_, i) => {
    const angle = turn + (i / count) * Math.PI * 2;
    return { x: middle.x + Math.cos(angle) * width * far, y: middle.y + Math.sin(angle) * height * far };
  });
  return { id: 'sands', width, height, walls: [], columns: [], places: ring(people, 0.36, Math.PI / people), boxes: [middle, ...ring(people, 0.18, 0)] };
}

export const sands: ArenaPlan = { id: 'sands', small: arena(SMALL, 4), large: arena(LARGE, 8) };
