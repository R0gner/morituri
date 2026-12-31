/** The Cross: the corners are walls, a cross stays free and is open at its four ends. All ways lead through the middle, or around the edge. */
import { LARGE, SMALL } from '../numbers';
import { plan, type Field, type Half } from './build';

/** Blocks in the four corners, so wide and so high */
const corners = ({ width, height, at }: Field, w0: number, h0: number): NonNullable<Half['walls']> => {
  const [w, h] = at(w0, h0);
  return [[(w - width) / 2, (h - height) / 2, w, h], [(width - w) / 2, (h - height) / 2, w, h]];
};
/**
 * In the large one some rise in the arms at the sides and some in those above and below. Stretched, one of them would have the shorter way
 * to a weapon: so the boxes at the sides move along x until it is the same for both. At 16:9 it is already.
 */
function beside({ at, wide, high }: Field): { shield: number; blade: number } {
  if (wide === 1) return { shield: 6.8, blade: 5 };
  const [ax, ay] = at(9, 1.8), [bx, by] = at(2.9, 4.5), y = 1.2 * high;
  return { shield: ax - Math.sqrt(bx * bx - ay * ay), blade: (ax * ax - bx * bx + (ay - y) * (ay - y) - (by - y) * (by - y)) / (2 * (ax - bx)) };
}

export const cross = plan('cross', SMALL, LARGE,
  (f) => ({ walls: corners(f, 5.2, 2.6), places: [f.at(-2.6, -2.6), f.at(2.6, -2.6)], first: [f.at(2.6, 0)], second: [f.at(0, -2.6)] }),
  (f) => {
    const { shield, blade } = beside(f), y = -1.2 * f.high;
    return { walls: corners(f, 6.6, 3.7), places: [f.at(-9, -1.8), f.at(-2.9, -4.5), f.at(2.9, -4.5), f.at(9, -1.8)], first: [f.at(0, -4.5), [shield, 0]], second: [[-blade, y], [blade, y]] };
  });
