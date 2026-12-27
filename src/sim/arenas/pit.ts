/** The Pit: small and closed on all sides. Nothing comes back, but nobody gets away. The broken columns stop only feet. */
import type { ArenaPlan } from '../types';
import { above, beside, build, rows } from './build';

const SMALL = { width: 16, height: 9 }, LARGE = { width: 24, height: 13.5 };

export const pit: ArenaPlan = {
  id: 'pit',
  small: build('pit', SMALL, { walls: [...above(SMALL, 0), ...beside(SMALL, 0)], broken: [[2, 0]], ...rows(SMALL, 4) }),
  large: build('pit', LARGE, { walls: [...above(LARGE, 0), ...beside(LARGE, 0)], broken: [[6, 0], [0, -3]], ...rows(LARGE, 8) }),
};
