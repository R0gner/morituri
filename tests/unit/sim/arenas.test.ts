import { describe, expect, test } from 'vitest';
import { ARENAS, arenaOf, numbers, wrapDeltaIn, type Arena, type Point } from '../../../src/sim';
import { all, fight, go, tap, THROW_RIGHT } from './help';

const GRID = 0.25;
const isFree = (arena: Arena, x: number, y: number, radius: number): boolean =>
  !arena.walls.some((w) => {
    const [dx, dy] = wrapDeltaIn(arena, x - w.x - w.width / 2, y - w.y - w.height / 2);
    return Math.hypot(Math.max(0, Math.abs(dx) - w.width / 2), Math.max(0, Math.abs(dy) - w.height / 2)) < radius;
  }) && !arena.columns.some((c) => Math.hypot(...wrapDeltaIn(arena, x - c.x, y - c.y)) < c.radius + radius);

/** Metres on foot from one place to everywhere, on a grid, also through open edges. Infinity: nobody gets there. */
function walkFrom(arena: Arena, from: Point): (to: Point) => number {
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

const both = ARENAS.flatMap((plan) => [[plan.id, 'small', plan.small, 4] as const, [plan.id, 'large', plan.large, 8] as const]);
describe.each(both)('%s, %s', (_id, _size, arena, people) => {
  const walks = arena.places.map((p) => walkFrom(arena, p));
  test('every place can be reached from everywhere', () => {
    for (const walk of walks) for (const p of [...arena.places, ...arena.boxes]) expect(walk(p)).toBeLessThan(60);
    expect((walks[0] as unknown as { missed: number }).missed).toBe(0);
  });

  test('everybody is equally far from the next shield, the next blade and the next one', () => {
    expect(arena.places).toHaveLength(people);
    const [middle, ...around] = arena.boxes;
    expect(middle).toEqual({ x: arena.width / 2, y: arena.height / 2 });
    const next = (list: Point[]): number[] => arena.places.map((p, i) => Math.min(...list.filter((q) => q !== p).map(walks[i]!)));
    for (const list of [around.filter((_, i) => i % 2 === 0), around.filter((_, i) => i % 2 === 1), arena.places]) {
      const far = next(list);
      expect(list).toHaveLength(list === arena.places ? people : people / 2);
      expect(Math.max(...far) / Math.min(...far), far.join(' ')).toBeLessThan(1.2);
      expect(Math.min(...far)).toBeGreaterThan(1.8);
    }
  });

  test('no throw gets stuck: all of them lie or stick somewhere where they can be taken', () => {
    for (const { x, y } of arena.places) for (let i = 0; i < 16; i++) {
      const world = fight([{ x, y, angle: (i / 16) * Math.PI * 2, right: i % 2 ? 'spear' : 'sword' }, { x, y }], arena);
      Object.assign(world.fighters[1]!, { state: 'down', lasts: 99 });
      go(world, 0.35, THROW_RIGHT);
      Object.assign(world.fighters[0]!, { state: 'down', time: 0, lasts: 99 });
      go(world, 14);
      expect(world.things).toHaveLength(1);
      const t = world.things[0]!;
      expect(t.mode).not.toBe('air');
      const near = Array.from({ length: 24 }, (_, k) => ({ x: t.x + Math.cos((k / 12) * Math.PI) * 0.9, y: t.y + Math.sin((k / 12) * Math.PI) * 0.9 }));
      expect(near.some((p) => isFree(arena, p.x, p.y, numbers.RADIUS))).toBe(true);
    }
  });
});

test('Four Gates: a spear and feet come through a gate, beside it they do not', () => {
  const arena = arenaOf('gates', 2), middle = arena.height / 2;
  const world = fight([{ x: 14, y: middle, right: 'spear' }, { x: 14, y: 2, right: 'spear' }], arena);
  const events = tap(world, 0.6, THROW_RIGHT, THROW_RIGHT);
  expect(all(events, 'edge')).toHaveLength(1);
  expect(all(events, 'wall')).toMatchObject([{ sticks: true }]);
  const feet = fight([{ x: 14, y: middle }, { x: 14, y: 2 }], arena);
  go(feet, 1, { moveX: 1 }, { moveX: 1 });
  expect(feet.fighters[0]!.x).toBeLessThan(5);
  expect(feet.fighters[1]!.x).toBeCloseTo(16.1, 2);
});
