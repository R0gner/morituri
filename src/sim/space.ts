/** The arena is connected at its edges: every distance is the short way around. */
import type { World } from './types';

type Size = { width: number; height: number };

/** Back into 0 up to size */
export const wrap = (value: number, size: number): number => ((value % size) + size) % size;
/** The short way from one place to another in one direction */
const short = (d: number, size: number): number => d - size * Math.round(d / size);

export const wrapDeltaIn = (size: Size, dx: number, dy: number): [number, number] => [short(dx, size.width), short(dy, size.height)];
export const wrapDelta = (world: World, dx: number, dy: number): [number, number] => wrapDeltaIn(world.arena, dx, dy);
/** The short way from angle a to angle b, -PI to PI */
export const turnTo = (a: number, b: number): number => short(b - a, Math.PI * 2);
