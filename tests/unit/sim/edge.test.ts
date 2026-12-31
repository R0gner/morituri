import { expect, test } from 'vitest';
import { ARENAS, arenaOf, createWorld, isOpen, numbers, openGround, WEAPONS, type Thing, type World } from '../../../src/sim';
import { all, fight, go, lay, STRIKE, tap } from './help';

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
  expect(all(tap(world, 0.5, STRIKE), 'hit')).toHaveLength(1);
  go(world, 2);
  expect(world.edge).toBe(0);
  go(world, CLOSING.after);
  expect(world.edge).toBeGreaterThan(0);
  const { edge } = world;
  Object.assign(world.fighters[1]!, { x: world.fighters[0]!.x + 1.2, y: world.fighters[0]!.y });
  expect(all(tap(world, 0.5, STRIKE), 'hit')).toHaveLength(1);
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

const apart = (id: string, people: 4 | 8, seed: number): World => {
  const world = createWorld({ arena: arenaOf(id, people), people: ['a', 'b'], seed });
  go(world, numbers.RISE + STEP);
  return world;
};
test.each(ARENAS.map((a) => a.id))('%s: two who avoid each other from the beginning see it close at 14 s', (id) => {
  const world = apart(id, 4, 1);
  go(world, CLOSING.notBefore - 0.1);
  expect(world.edge).toBe(0);
  go(world, 0.2);
  expect(world.edge).toBeGreaterThan(0);
  expect(world.edge).toBeLessThan(0.01);            // slowly, without a leap
});

test('while they have three it does not count, but from the moment two are left', () => {
  const world = fight([{ x: 5 }, { x: 10 }, { x: 15 }]);
  go(world, 20);
  Object.assign(world.fighters[2]!, { state: 'dead' });
  go(world, CLOSING.after - 0.1);
  expect(world.edge).toBe(0);
  go(world, 0.2);
  expect(world.edge).toBeGreaterThan(0);
});

const weapons = (world: World): Thing[] => world.things.filter((t) => t.mode !== 'air' && isOpen(world, t) && WEAPONS[t.kind].strike.effect === 'kill');
test.each(ARENAS.flatMap((a) => [4, 8].map((people) => [a.id, people] as const)))('%s for %i: there is always something to fight with in the open middle', (id, people) => {
  for (let seed = 0; seed < 5; seed++) {
    const world = apart(id, people as 4 | 8, seed), { width, height } = world.arena;
    go(world, CLOSING.notBefore + 1);
    for (let second = 0; second < 80; second++) {
      // Nobody takes anything, nobody is hit
      world.fighters.forEach((f, i) => Object.assign(f, { x: width / 2 + (i ? 1.5 : -1.5), y: height / 2 + 0.8, state: 'free' }));
      const before = weapons(world);
      go(world, 1);
      if (world.phase !== 'fight') break;
      const now = weapons(world), gone = before.filter((t) => isOpen(world, t) && !world.things.includes(t));
      if (now.length < numbers.WEAPONS_STAY) expect(gone, `${second} s`).toEqual([]);
      if (second > 12) expect(now.length, `${second} s, seed ${seed}`).toBeGreaterThan(0);
      expect(world.things.filter((t) => t.mode !== 'air').length).toBeLessThanOrEqual(numbers.MOST_THINGS);
    }
  }
});

test('what lies beyond the line goes before a weapon in the middle, however old that is', () => {
  const world = two();
  world.edge = CLOSING.most;
  lay(world, 'halberd', 10, 6);
  lay(world, 'sword', 9, 6);
  for (let i = 0; i < 40; i++) lay(world, 'spear', 1, 1);
  for (let i = 0; i < 10; i++) lay(world, 'roundShield', 10, 6);
  go(world, STEP);
  expect(world.things).toHaveLength(numbers.MOST_THINGS);
  expect(world.things.slice(0, 2).map((t) => t.kind)).toEqual(['halberd', 'sword']);
  for (let i = 0; i < 40; i++) lay(world, 'roundShield', 10, 6);
  go(world, STEP);
  expect(world.things.slice(0, 2).map((t) => t.kind)).toEqual(['halberd', 'sword']);
});

test('whoever stays outside dies', () => {
  const world = two();
  Object.assign(world.fighters[0]!, { x: 1, y: 1 });
  world.edge = CLOSING.most / 2;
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
