import { expect, test } from 'vitest';
import { Aim } from '../../src/aim';
import { arenaOf, createWorld, remember, stepWorld, type Frame, type World } from '../../src/sim';

// The pointer is a place in the arena here, the camera has a test of its own
const shown = (world: World, before = remember(world), blend = 1): Aim => {
  const aim = new Aim((x, y) => (x < -50 ? null : { x, y }));
  aim.begin();
  aim.show({ world, before, blend, events: [] } as unknown as Frame);
  return aim;
};
// Three, so that the round goes on when one is dead
const fight = (): World => createWorld({ arena: arenaOf('sands', 3), people: ['a', 'b', 'c'], seed: 1 });

test('from the gladiator to the pointer, straight on the screen, also past an open edge', () => {
  const world = fight(), me = world.fighters[0]!, aim = shown(world);
  me.x = 1; me.y = 5;
  expect(aim.at('a', { x: 1, y: 9 })).toEqual({ lookX: 0, lookY: 1, mark: null });
  expect(aim.at('a', { x: world.arena.width - 1, y: 5 })).toEqual({ lookX: 1, lookY: 0, mark: null });
  expect(aim.at('a', { x: -3, y: 5 })).toEqual({ lookX: -1, lookY: 0, mark: null });
});
test('from where they are drawn, between two steps', () => {
  const world = fight(), me = world.fighters[0]!;
  me.x = 4; me.y = 5;
  const before = remember(world);
  me.x = 6;
  expect(shown(world, before, 0.5).at('a', { x: 5, y: 8 })).toMatchObject({ lookX: 0, lookY: 1 });
});
test('on themselves or where nothing is seen it stays as it was', () => {
  const world = fight(), me = world.fighters[0]!, aim = shown(world);
  me.x = 5; me.y = 5;
  expect(aim.at('a', { x: 5.1, y: 5 })).toMatchObject({ lookX: 0, lookY: 0 });
  aim.at('a', { x: 5, y: 2 });
  for (const pointer of [{ x: 5.1, y: 5 }, { x: -99, y: 0 }]) expect(aim.at('a', pointer)).toMatchObject({ lookX: 0, lookY: -1 });
  expect(aim.at('nobody', { x: 1, y: 1 })).toBeNull();
});
test('the mark of the dead comes to the pointer, stays there, and never goes over the edge', () => {
  const world = fight(), me = world.fighters[0]!, aim = shown(world), { width } = world.arena;
  Object.assign(me, { state: 'dead', mark: { x: 5, y: 5 } });
  world.phase = 'fight';
  const go = (x: number, y: number): void => {
    for (let i = 0; i < 400; i++) {
      const { mark } = aim.at('a', { x, y })!;
      stepWorld(world, world.fighters.map((f) => ({ ...f.before, moveX: f === me ? mark!.x : 0, moveY: f === me ? mark!.y : 0 })));
    }
  };
  go(9, 7);
  expect(me.mark!.x).toBeCloseTo(9, 1);
  expect(me.mark!.y).toBeCloseTo(7, 1);
  go(width + 5, 7);
  expect(me.mark!.x).toBeGreaterThan(width - 0.5);
  expect(me.mark!.x).toBeLessThan(width);
});
