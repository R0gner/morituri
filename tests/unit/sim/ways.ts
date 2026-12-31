/** Ways on foot in an arena, worked out by trying every place: nothing in it is taken from the rules but where the walls are. */
import { numbers, wrapDeltaIn, type Arena, type Point } from '../../../src/sim';

const GRID = 0.25;
export const isFree = (arena: Arena, x: number, y: number, radius: number): boolean =>
  !arena.walls.some((w) => {
    const [dx, dy] = wrapDeltaIn(arena, x - w.x - w.width / 2, y - w.y - w.height / 2);
    return Math.hypot(Math.max(0, Math.abs(dx) - w.width / 2), Math.max(0, Math.abs(dy) - w.height / 2)) < radius;
  }) && !arena.columns.some((c) => Math.hypot(...wrapDeltaIn(arena, x - c.x, y - c.y)) < c.radius + radius);

/** Metres on foot from one place to everywhere, on a grid, also through open edges. Infinity: nobody gets there. */
export function walkFrom(arena: Arena, from: Point): (to: Point) => number {
  const cols = Math.round(arena.width / GRID), lines = Math.round(arena.height / GRID), far = new Float64Array(cols * lines).fill(Infinity);
  const cell = ({ x, y }: Point): number => (Math.round(y / GRID) % lines) * cols + (Math.round(x / GRID) % cols);
  const free = Array.from(far, (_, i) => isFree(arena, (i % cols) * GRID, Math.floor(i / cols) * GRID, numbers.RADIUS - 0.05));
  let edge = [cell(from)];
  far[edge[0]!] = 0;
  while (edge.length) {
    const next = new Set<number>();
    for (const i of edge) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const j = ((Math.floor(i / cols) + dy + lines) % lines) * cols + (((i % cols) + dx + cols) % cols), d = far[i]! + Math.hypot(dx, dy) * GRID;
      if (free[j] && d < far[j]! - 1e-9) { far[j] = d; next.add(j); }
    }
    edge = [...next];
  }
  const missed = free.filter((f, i) => f && far[i] === Infinity).length;
  return Object.assign((to: Point) => far[cell(to)]!, { missed });
}

/** Metres from one place to another: straight if nothing is in the way, the short way around, otherwise as they are walked on the grid */
export function wayTo(arena: Arena, from: Point, walk: (to: Point) => number): (to: Point) => number {
  return (to) => {
    const [dx, dy] = wrapDeltaIn(arena, to.x - from.x, to.y - from.y), far = Math.hypot(dx, dy), n = Math.ceil(far / 0.05);
    for (let i = 1; i < n; i++) if (!isFree(arena, from.x + (dx * i) / n, from.y + (dy * i) / n, numbers.RADIUS - 0.05)) return walk(to);
    return far;
  };
}
