/** The Passage: closed above and below, open left and right. Walls make a lane in the middle, and what is thrown along it comes round again and again. */
import { LARGE, SMALL } from '../numbers';
import type { ArenaPlan } from '../types';
import { above, build, rows, THICK } from './build';

export const passage: ArenaPlan = {
  id: 'passage',
  small: build('passage', SMALL, { walls: [...above(SMALL, 0), [0, -1.5, 5, THICK]], ...rows(SMALL, 4) }),
  large: build('passage', LARGE, { walls: [...above(LARGE, 0), [0, -1.7, 4, THICK], [-5.75, -1.7, 3.5, THICK], [5.75, -1.7, 3.5, THICK]], ...rows(LARGE, 8) }),
};
