import { expect, test } from 'vitest';
import { ARENAS, arenaOf } from '../../../src/sim';
import { all, fight, go, tap, THROW_RIGHT } from './help';

test.each(ARENAS)('$id: the middle comes first, everything lies free, and what is on one side is on the other', (plan) => {
  for (const [people, arena] of [[4, plan.small], [8, plan.large]] as const) {
    expect(arena.places).toHaveLength(people);
    expect(arena.boxes[0]).toEqual({ x: arena.width / 2, y: arena.height / 2 });
    expect(arena.boxes.length % 2).toBe(1);
    for (const list of [arena.places, arena.boxes]) for (const { x, y } of list) {
      expect(list.some((p) => Math.abs(p.x - (arena.width - x)) < 1e-9 && Math.abs(p.y - (arena.height - y)) < 1e-9)).toBe(true);
      expect(arena.walls.some((w) => x > w.x - 0.4 && x < w.x + w.width + 0.4 && y > w.y - 0.4 && y < w.y + w.height + 0.4)).toBe(false);
    }
  }
});

test('Four Gates: a spear and feet come through a gate, beside it they do not', () => {
  const arena = arenaOf('gates', 2), middle = arena.height / 2;
  const world = fight([{ x: 17, y: middle, right: 'spear' }, { x: 17, y: 2, right: 'spear' }], arena);
  const events = tap(world, 0.4, THROW_RIGHT, THROW_RIGHT);
  expect(all(events, 'edge')).toHaveLength(1);
  expect(all(events, 'wall')).toMatchObject([{ sticks: true }]);
  const feet = fight([{ x: 17, y: middle }, { x: 17, y: 2 }], arena);
  go(feet, 1, { moveX: 1 }, { moveX: 1 });
  expect(feet.fighters[0]!.x).toBeLessThan(5);
  expect(feet.fighters[1]!.x).toBeCloseTo(19.1, 2);
});
