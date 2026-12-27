/** Four Gates: walls all around, with a gate in the middle of each side. */
import { LARGE, SMALL } from '../numbers';
import type { Arena, ArenaPlan, Rect } from '../types';
import { places } from './ring';

const THICK = 0.5;

function arena(size: { width: number; height: number }, people: number, gate: number): Arena {
  const { width, height } = size, long = (width - gate) / 2, high = (height - gate) / 2;
  const walls: Rect[] = [0, width - long].flatMap((x) => [0, height - THICK].map((y) => ({ x, y, width: long, height: THICK })));
  walls.push(...[0, width - THICK].flatMap((x) => [0, height - high].map((y) => ({ x, y, width: THICK, height: high }))));
  return { id: 'gates', width, height, walls, columns: [], ...places(size, people) };
}

export const gates: ArenaPlan = { id: 'gates', small: arena(SMALL, 4, 3), large: arena(LARGE, 8, 4) };
