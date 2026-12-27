/** The Cross: the corners are walls, a cross stays free and is open at its four ends. All ways lead through the middle, or around the edge. */
import { LARGE, SMALL } from '../numbers';
import type { ArenaPlan } from '../types';
import { build, type Half } from './build';

/** Blocks in the four corners, so wide and so high */
const corners = ({ width, height }: typeof SMALL, w: number, h: number): NonNullable<Half['walls']> =>
  [[(w - width) / 2, (h - height) / 2, w, h], [(width - w) / 2, (h - height) / 2, w, h]];

export const cross: ArenaPlan = {
  id: 'cross',
  small: build('cross', SMALL, { walls: corners(SMALL, 5.2, 2.6), places: [[-2.6, -2.6], [2.6, -2.6]], first: [[2.6, 0]], second: [[0, -2.6]] }),
  large: build('cross', LARGE, {
    walls: corners(LARGE, 6.6, 3.7), places: [[-9, -1.8], [-2.9, -4.5], [2.9, -4.5], [9, -1.8]], first: [[0, -4.5], [6.8, 0]], second: [[-5, -1.2], [5, -1.2]],
  }),
};
