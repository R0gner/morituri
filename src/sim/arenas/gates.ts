/** Four Gates: walls all around, with a gate in the middle of each side. Whoever holds a gate can come from two sides. */
import { LARGE, SMALL } from '../numbers';
import type { Arena, ArenaPlan } from '../types';
import { above, beside, build, GATE, rows } from './build';

const arena = (size: typeof SMALL, people: 4 | 8): Arena => build('gates', size, { walls: [...above(size, GATE), ...beside(size, GATE)], ...rows(size, people) });
export const gates: ArenaPlan = { id: 'gates', small: arena(SMALL, 4), large: arena(LARGE, 8) };
