/** The Cross: the corners are walls, a cross stays free and is open at its four ends. All ways lead through the middle, or around the edge. */
import { LARGE, SMALL } from '../numbers';
import type { ArenaPlan } from '../types';
import { build, type Half } from './build';

/** Blocks in the four corners, so wide and so high */
const corners = ({ width, height }: typeof SMALL, w: number, h: number): NonNullable<Half['walls']> =>
  [[(w - width) / 2, (h - height) / 2, w, h], [(width - w) / 2, (h - height) / 2, w, h]];

export const cross: ArenaPlan = {
  id: 'cross',
  small: build('cross', SMALL, { walls: corners(SMALL, 6, 3), places: [[-3, -3], [3, -3]], first: [[3, 0]], second: [[0, -3]] }),
  large: build('cross', LARGE, {
    walls: corners(LARGE, 8, 4.5), places: [[-11, -2.2], [-3.5, -5.5], [3.5, -5.5], [11, -2.2]], first: [[0, -5.5], [8, 0]], second: [[-6, -1.5], [6, -1.5]],
  }),
};
