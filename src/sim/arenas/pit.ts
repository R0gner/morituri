/** The Pit: small and closed on all sides. Nothing comes back, but nobody gets away. The broken columns stop only feet. */
import type { ArenaPlan } from '../types';
import { above, beside, build, rows } from './build';

const SMALL = { width: 15, height: 8.4375 }, LARGE = { width: 20, height: 11.25 };

export const pit: ArenaPlan = {
  id: 'pit',
  small: build('pit', SMALL, { walls: [...above(SMALL, 0), ...beside(SMALL, 0)], broken: [[1.9, 0]], ...rows(SMALL, 4) }),
  large: build('pit', LARGE, { walls: [...above(LARGE, 0), ...beside(LARGE, 0)], broken: [[5, 0], [0, -2.6]], ...rows(LARGE, 8) }),
};
