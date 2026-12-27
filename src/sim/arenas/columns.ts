/** The Columns: open on all sides, a ring of columns around the middle. Cover from throws, and a column to dance around. */
import { LARGE, SMALL } from '../numbers';
import type { ArenaPlan } from '../types';
import { build, rows } from './build';

export const columns: ArenaPlan = {
  id: 'columns',
  small: build('columns', SMALL, { columns: [[-2.5, -1.5], [2.5, -1.5]], broken: [[6.5, 0], [0, -3.9]], ...rows(SMALL, 4) }),
  large: build('columns', LARGE, { columns: [[0, -3.6], [-4.4, -1.6], [4.4, -1.6]], broken: [[10.2, -1.8], [-10.2, -1.8], [5.75, -5.6]], ...rows(LARGE, 8) }),
};
