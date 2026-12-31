/** The Columns: open on all sides, a ring of columns around the middle. Cover from throws, and a column to dance around. */
import { LARGE, SMALL } from '../numbers';
import { plan, rows, type Field } from './build';

/** The broken ones near the upper edge: somebody still fits between them and those at the lower one */
const rim = ({ high, height }: Field, y: number): number => -Math.min(y * high, height / 2 - 0.86);

/** The ring of the small one: beside it the way along the row in which they rise stays free */
const ring = (f: Field, x: number): readonly [number, number] => [x * f.wide, -Math.min(1.5 * f.high, f.height / 4 - 0.89)];

export const columns = plan('columns', SMALL, LARGE,
  (f) => ({ columns: [ring(f, -2.5), ring(f, 2.5)], broken: [f.at(6.5, 0), [0, rim(f, 3.9)]], ...rows(f, 4) }),
  (f) => ({ columns: [f.at(0, -3.6), f.at(-4.4, -1.6), f.at(4.4, -1.6)], broken: [f.at(10.2, -1.8), f.at(-10.2, -1.8), [5.75 * f.wide, rim(f, 5.6)]], ...rows(f, 8) }));
