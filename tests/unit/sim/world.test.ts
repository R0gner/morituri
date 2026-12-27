import { expect, test } from 'vitest';
import { arenaOf, botInput, createBrain, createWorld, emptyInput, numbers, remember, stepWorld, wrapDelta, type World } from '../../../src/sim';

const people = (count: number): string[] => Array.from({ length: count }, (_, i) => `bot-${i}`);
const start = (count = 2, seed = 1): World => createWorld({ arena: arenaOf('sands', count), people: people(count), seed });
const play = (seed: number): World[] => {
  const world = start(8, seed), brains = world.fighters.map((f) => createBrain('middle', seed + f.id)), out: World[] = [];
  for (let i = 0; i < 3600; i++) {
    stepWorld(world, world.fighters.map((f) => botInput(world, f.id, brains[f.id]!)));
    if (i % 60 === 0) out.push(structuredClone(world));
  }
  return out;
};

test('the same seed and the same inputs give the same round', { timeout: 120_000 }, () => {
  expect(play(7)).toEqual(play(7));
  expect(play(7)).not.toEqual(play(8));
});

test('nobody can do anything while the platforms rise', () => {
  const world = start(), { x } = world.fighters[0]!;
  stepWorld(world, [{ ...emptyInput(), moveX: 1 }]);
  expect(world.fighters[0]!.x).toBe(x);
});

test('4.5 metres in a second, also diagonally, and through an open edge', () => {
  const world = start();
  while (world.phase === 'rise') stepWorld(world, []);
  const f = world.fighters[0]!;
  Object.assign(world.fighters[1]!, { x: 5, y: 1 });
  Object.assign(f, { x: world.arena.width - 1, y: 6 });
  const run = (steps: number): void => { for (let i = 0; i < steps; i++) stepWorld(world, [{ ...emptyInput(), moveX: 1, moveY: 1 }]); };
  run(5);                                           // so long until the feet are at full speed
  const before = remember(world).fighters[0]!;
  run(60);
  const [dx, dy] = wrapDelta(world, f.x - before.x, f.y - before.y);
  expect(Math.hypot(dx, dy)).toBeCloseTo(numbers.WALK);
  expect(f.x).toBeLessThan(3.5);
  expect(f.angle).toBeCloseTo(Math.PI / 4);
});

test('two who stand in each other are moved apart, not all at once', () => {
  const world = start();
  while (world.phase === 'rise') stepWorld(world, []);
  const [a, b] = world.fighters;
  Object.assign(a!, { x: 0.1, y: 5 });
  Object.assign(b!, { x: world.arena.width - 0.1, y: 5 });
  for (let i = 0; i < 4; i++) stepWorld(world, []);
  expect(Math.hypot(...wrapDelta(world, a!.x - b!.x, a!.y - b!.y))).toBeCloseTo(numbers.RADIUS * 2);
});
