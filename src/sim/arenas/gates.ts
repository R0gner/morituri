/** Four Gates: walls all around, with a gate in the middle of each side. Whoever holds a gate can come from two sides. */
import { LARGE, SMALL } from '../numbers';
import { above, beside, GATE, plan, rows, type Field, type Half } from './build';

const half = (people: 4 | 8) => (f: Field): Half => ({ walls: [...above(f, GATE), ...beside(f, GATE)], ...rows(f, people) });
export const gates = plan('gates', SMALL, LARGE, half(4), half(8));
