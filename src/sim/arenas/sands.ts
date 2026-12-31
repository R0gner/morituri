/** The Sands: all four sides open, nothing in the way. Whatever is thrown comes back, from everywhere. */
import { LARGE, SMALL } from '../numbers';
import { plan, rows } from './build';

export const sands = plan('sands', SMALL, LARGE, (f) => rows(f, 4), (f) => rows(f, 8));
