/** The Columns: open on all sides, a ring of columns around the middle. Cover from throws, and a column to dance around. */
import { LARGE, SMALL } from '../numbers';
import type { ArenaPlan } from '../types';
import { build, rows } from './build';

export const columns: ArenaPlan = {
  id: 'columns',
  small: build('columns', SMALL, { columns: [[-2.5, -1.5], [2.5, -1.5]], broken: [[7.5, 0], [0, -4.5]], ...rows(SMALL, 4) }),
  large: build('columns', LARGE, { columns: [[0, -4], [-5.5, -2], [5.5, -2]], broken: [[12.5, -2], [-12.5, -2], [7, -7]], ...rows(LARGE, 8) }),
};
