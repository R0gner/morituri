/** The Passage: closed above and below, open left and right. Walls make a lane in the middle, and what is thrown along it comes round again and again. */
import { LARGE, SMALL } from '../numbers';
import { above, plan, rows, THICK } from './build';

/** Metres between two walls of the lane, never less */
const GAP = 2;

export const passage = plan('passage', SMALL, LARGE,
  (f) => ({ walls: [...above(f, 0), [...f.at(0, -1.5), 5 * f.wide, THICK]], ...rows(f, 4) }),
  (f) => {
    const less = Math.max(0, GAP - 2 * f.wide), long = 4 * f.wide - less, short = 3.5 * f.wide - less;
    return { walls: [...above(f, 0), [...f.at(0, -1.7), long, THICK], [...f.at(-5.75, -1.7), short, THICK], [...f.at(5.75, -1.7), short, THICK]], ...rows(f, 8) };
  });
