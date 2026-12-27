import { expect, test } from 'vitest';
import { ARENAS, arenaOf, isOpen, numbers, openGround, type World } from '../../../src/sim';
import { all, fight, go, RIGHT, tap } from './help';

const { CLOSING, STEP } = numbers;
/** Two are left, far from each other, and everybody has had time to get a weapon */
const two = (): World => {
  const world = fight([{ x: 9, right: 'sword' }, { x: 11, y: 5, right: 'sword' }, { x: 19 }]);
  Object.assign(world.fighters[2]!, { state: 'dead' });
  world.time = CLOSING.notBefore;
  world.nextSpear = Infinity;
  return world;
};

test('the edge closes if two are left and nobody has met for 12 s, slowly and no further than the middle', () => {
  const world = two();
  expect(all(go(world, CLOSING.after - 0.1), 'stoneThrown')).toHaveLength(0);
  expect([world.edge, openGround(world)]).toEqual([0, { x: 0, y: 0, width: 20, height: 10 }]);
  const spears = all(go(world, 0.2 + CLOSING.time / 2), 'stoneThrown');
  expect(spears.length).toBeGreaterThan(CLOSING.time / 2 / CLOSING.every - 2);
  expect(spears.every((e) => e.kind === 'spear' && e.from === -1)).toBe(true);
  expect(world.edge).toBeCloseTo(CLOSING.most / 2, 1);
  go(world, CLOSING.time);
  expect(world.edge).toBe(CLOSING.most);
  expect(openGround(world)).toEqual({ x: expect.closeTo(6), y: expect.closeTo(3), width: expect.closeTo(8), height: expect.closeTo(4) });
  expect(world.fighters.map((f) => f.state)).toEqual(['free', 'free', 'dead']);     // whoever stays inside is not thrown at
});

test('whoever meets the other begins the time again, but not once it closes', () => {
  const world = two();
  go(world, CLOSING.after - 1);
  Object.assign(world.fighters[1]!, { x: 10.2, angle: Math.PI });
  Object.assign(world.fighters[0]!, { angle: 0, holds: [null, null] });
  expect(all(tap(world, 0.5, RIGHT), 'hit')).toHaveLength(1);
  go(world, 2);
  expect(world.edge).toBe(0);
  go(world, CLOSING.after);
  expect(world.edge).toBeGreaterThan(0);
  const { edge } = world;
  Object.assign(world.fighters[1]!, { x: world.fighters[0]!.x + 1.2, y: world.fighters[0]!.y });
  expect(all(tap(world, 0.5, RIGHT), 'hit')).toHaveLength(1);
  expect(world.edge).toBeGreaterThan(edge);
});

test('stones of the dead do not count, and with three nothing closes', () => {
  const world = two();
  for (let i = 0; i < 13; i++) { world.stones.push({ x: world.fighters[0]!.x, y: world.fighters[0]!.y, from: 2, landsIn: STEP, kind: 'stone' }); go(world, 1); }
  expect(world.edge).toBeGreaterThan(0);
  const three = fight([{ x: 5 }, { x: 10 }, { x: 15 }]);
  three.nextSpear = Infinity;
  go(three, 40);
  expect([three.edge, three.quiet]).toEqual([0, 0]);
});

test('whoever stays outside dies', () => {
  const world = two();
  Object.assign(world.fighters[0]!, { x: 1, y: 1 });
  world.quiet = CLOSING.after + CLOSING.time / 2;
  expect(all(go(world, 6), 'death')).toMatchObject([{ who: 0, by: -1, kind: 'spear' }]);
  expect(world.winner).toBe(1);
});

test('in every arena the middle that stays open has room for two', () => {
  for (const { id } of ARENAS) for (const people of [4, 8]) {
    const world = fight([{ x: 1 }, { x: 2 }], arenaOf(id, people));
    world.edge = CLOSING.most;
    const { width, height } = openGround(world), { arena } = world;
    expect(Math.min(width, height), id).toBeGreaterThan(3.3);
    expect(isOpen(world, { x: arena.width / 2, y: arena.height / 2 }, 1.5), id).toBe(true);
    expect(arena.walls.some((w) => arena.width / 2 > w.x - 0.5 && arena.width / 2 < w.x + w.width + 0.5 && arena.height / 2 > w.y - 0.5 && arena.height / 2 < w.y + w.height + 0.5), id).toBe(false);
  }
});
