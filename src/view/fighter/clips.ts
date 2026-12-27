/** Movements worked out when they are needed for the first time, and how their time fits the times of the rules */
import { solve, type Move } from './solve';
import type { Clip } from './pose';

const known = new Map<Move, Clip>();
export function clipOf(move: Move): Clip {
  let clip = known.get(move);
  if (!clip) known.set(move, clip = solve(move));
  return clip;
}

/** [time in the rules, time in the movement] */
export type Beat = readonly [number, number];
/** How much quicker than written the way into a windup may be. What does not fit is left out at its beginning. */
const HASTE = 1.7;
/**
 * The poses stay, only time runs differently. The blow itself begins and ends exactly with the active time. A long windup waits
 * near its furthest pose while it still creeps on, a short one begins later in the movement.
 */
export function beats({ length, marks: [blow, over] }: Clip, windup: number, active: number, recover: number): Beat[] {
  const start = Math.max(0, blow - windup * HASTE), all: Beat[] = [[0, start]];
  if (windup > blow * 1.1) all.push([blow * 0.72, blow * 0.72], [windup - blow * 0.2, blow * 0.86]);
  all.push([windup, blow], [windup + active, over]);
  const rest = length - over;
  if (recover > rest * 1.1) all.push([windup + active + rest * 0.25, over + rest * 0.25], [windup + active + recover - rest * 0.7, over + rest * 0.32]);
  all.push([windup + active + recover, length]);
  return all;
}
/** Straight from beat to beat: the poses themselves are smooth, and a blow may begin suddenly */
export function timeAt(all: readonly Beat[], t: number): number {
  let i = 0;
  while (i < all.length - 2 && t > all[i + 1]![0]) i++;
  const [a, x] = all[i]!, [b, y] = all[i + 1]!;
  return x + (y - x) * Math.max(0, Math.min(1, (t - a) / (b - a)));
}
