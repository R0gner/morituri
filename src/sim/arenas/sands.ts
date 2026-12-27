/** The Sands: all four sides open, nothing in the way. Whatever is thrown comes back, from everywhere. */
import { LARGE, SMALL } from '../numbers';
import type { ArenaPlan } from '../types';
import { build, rows } from './build';

export const sands: ArenaPlan = { id: 'sands', small: build('sands', SMALL, rows(SMALL, 4)), large: build('sands', LARGE, rows(LARGE, 8)) };
