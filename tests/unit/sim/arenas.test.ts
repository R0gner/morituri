import { describe, expect, test } from 'vitest';
import { ARENAS, arenaOf, numbers, type Point } from '../../../src/sim';
import { all, fight, go, tap, THROW } from './help';
import { isFree, walkFrom } from './ways';

const { SHAPE } = numbers;
/** 16:9, and the narrowest and the widest there is. What lies between them is in shapes.test.ts. */
const both = [SHAPE.usual, SHAPE.least, SHAPE.most].flatMap((shape) => ARENAS.flatMap(({ id }) => [[id, 'small', shape.toFixed(2), arenaOf(id, 4, shape), 4] as const, [id, 'large', shape.toFixed(2), arenaOf(id, 8, shape), 8] as const]));
describe.each(both)('%s, %s, %s', (_id, _size, _shape, arena, people) => {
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
      // The Pit is the lowest: 1.81 m at its widest, and the grid is 0.25 m
      expect(Math.min(...far)).toBeGreaterThan(arena.shape ? 1.7 : 1.8);
    }
  });

  test('no throw gets stuck: all of them lie or stick somewhere where they can be taken', () => {
    for (const { x, y } of arena.places) for (let i = 0; i < 16; i += arena.shape ? 5 : 1) {
      const world = fight([{ x, y, angle: (i / 16) * Math.PI * 2, right: i % 2 ? 'spear' : 'sword' }, { x, y }], arena);
      Object.assign(world.fighters[1]!, { state: 'down', lasts: 99 });
      go(world, 0.35, THROW);
      Object.assign(world.fighters[0]!, { state: 'down', time: 0, lasts: 99 });
      go(world, 14);
      expect(world.things).toHaveLength(1);
      const t = world.things[0]!;
      expect(t.mode).not.toBe('air');
      const near = Array.from({ length: 24 }, (_, k) => ({ x: t.x + Math.cos((k / 12) * Math.PI) * 0.9, y: t.y + Math.sin((k / 12) * Math.PI) * 0.9 }));
      expect(near.some((p) => isFree(arena, p.x, p.y, numbers.RADIUS))).toBe(true);
    }
  }, 60_000);
});

test('Four Gates: a spear and feet come through a gate, beside it they do not', () => {
  const arena = arenaOf('gates', 2), middle = arena.height / 2;
  const world = fight([{ x: 14, y: middle, right: 'spear' }, { x: 14, y: 2, right: 'spear' }], arena);
  const events = tap(world, 0.6, THROW, THROW);
  expect(all(events, 'edge')).toHaveLength(1);
  expect(all(events, 'wall')).toMatchObject([{ sticks: true }]);
  const feet = fight([{ x: 14, y: middle }, { x: 14, y: 2 }], arena);
  go(feet, 1, { moveX: 1 }, { moveX: 1 });
  expect(feet.fighters[0]!.x).toBeLessThan(5);
  expect(feet.fighters[1]!.x).toBeCloseTo(16.1, 2);
});
