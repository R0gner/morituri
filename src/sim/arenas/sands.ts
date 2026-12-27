/** The Sands: all four sides open, nothing in the way. */
import { LARGE, SMALL } from '../numbers';
import type { Arena, ArenaPlan } from '../types';
import { places } from './ring';

const arena = (size: { width: number; height: number }, people: number): Arena => ({ id: 'sands', ...size, walls: [], columns: [], ...places(size, people) });

export const sands: ArenaPlan = { id: 'sands', small: arena(SMALL, 4), large: arena(LARGE, 8) };
