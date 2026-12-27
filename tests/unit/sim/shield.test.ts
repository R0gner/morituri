import { expect, test } from 'vitest';
import { WEAPONS, type World } from '../../../src/sim';
import { all, fight, go, LEFT, RIGHT, ROLL, states, tap, type Press } from './help';

const facing = Math.PI;
/** 0 strikes with it, 1 stands in front with a round shield that is up already */
function against(right: 'sword' | 'axe' | 'spear', angle = facing): World {
  const world = fight([{ x: 5, right }, { x: 6.5, angle, left: 'roundShield' }]);
  go(world, 0.3, null, LEFT);
  return world;
}
/** Everything for a moment, 1 holds the shield all the time */
const strike = (world: World, seconds = 0.3) => [...go(world, 1 / 60, RIGHT, LEFT), ...go(world, seconds, null, LEFT)];

test('a shield is up as long as the button is held, and one walks slowly behind it', () => {
  const world = against('sword');
  expect(states(world)[1]).toBe('raise');
  const { x } = world.fighters[1]!;
  go(world, 1, null, { ...LEFT, moveX: 1, lookX: -1 });
  expect(world.fighters[1]!.x - x).toBeGreaterThan(2);
  expect(world.fighters[1]!.x - x).toBeLessThan(2.3);
  go(world, 0.1);
  expect(states(world)[1]).toBe('free');
});

test('a strike from the front is stopped, and whoever struck staggers', () => {
  const world = against('sword'), events = strike(world, 0.2);
  expect(all(events, 'block')).toMatchObject([{ who: 1, by: 0, kind: 'sword', perfect: false, broken: false }]);
  expect(all(events, 'hit')).toHaveLength(0);
  expect(states(world)).toEqual(['stagger', 'raise']);
  go(world, 0.35, null, LEFT);
  expect(states(world)).toEqual(['free', 'raise']);
});

test('a shield covers only the front', () => {
  const world = against('sword', 0);
  expect(all(strike(world), 'death')).toMatchObject([{ who: 1 }]);
});

test('an axe tears the shield out of the hand, but nobody is hurt', () => {
  const world = against('axe');
  strike(world);
  expect(states(world)[1]).toBe('stagger');
  expect(world.fighters[1]!.holds).toEqual([null, null]);
  expect(world.things).toMatchObject([{ kind: 'roundShield' }]);
});

test('heavy weapons break the block: down, and the shield is gone', () => {
  const world = fight([{ x: 5, both: 'halberd' }, { x: 7, angle: facing, left: 'largeShield' }]);
  go(world, 0.3, null, LEFT);
  expect(all(strike(world, 0.4), 'block')).toMatchObject([{ broken: true }]);
  expect(states(world)[1]).toBe('down');
  expect(world.fighters[1]!.holds).toEqual([null, null]);
});

test('raised at the last moment: even a heavy weapon is stopped, and the other one staggers for long', () => {
  const world = fight([{ x: 5, both: 'halberd' }, { x: 7, angle: facing, left: 'largeShield' }]);
  go(world, WEAPONS.halberd.strike.windup - 0.05, RIGHT);
  const events = go(world, 0.2, null, LEFT);
  expect(all(events, 'block')).toMatchObject([{ perfect: true, broken: false }]);
  go(world, 0.3, null, LEFT);
  expect(states(world)).toEqual(['stagger', 'raise']);
});

test('hammering on the button is no perfect block', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6.5, angle: facing, left: 'roundShield' }]);
  go(world, 0.2, null, LEFT);
  go(world, WEAPONS.sword.strike.windup - 0.05, RIGHT);
  const events = go(world, 0.2, null, LEFT);
  expect(all(events, 'block')).toMatchObject([{ perfect: false }]);
});

test('a short tap bashes and knocks down', () => {
  const world = fight([{ x: 5, left: 'roundShield' }, { x: 6, right: 'sword' }]);
  const events = tap(world, 0.6, LEFT);
  expect(all(events, 'swing')).toMatchObject([{ kind: 'roundShield' }]);
  expect(all(events, 'hit')).toMatchObject([{ who: 1, kind: 'roundShield', kills: false }]);
  expect(all(events, 'down')).toHaveLength(1);
  expect(world.things).toMatchObject([{ kind: 'sword', mode: 'ground' }]);
});

test('held longer and then let go it does not', () => {
  const world = fight([{ x: 5, left: 'roundShield' }, { x: 6 }]);
  go(world, 0.25, LEFT);
  expect(all(go(world, 0.4), 'swing')).toHaveLength(0);
});

test('behind the shield the other hand strikes, and the shield is up again after it', () => {
  const world = fight([{ x: 5, left: 'roundShield', right: 'sword' }, { x: 6.5 }, { x: 15 }]);
  const both: Press = { hand: [true, true] };
  go(world, 0.3, LEFT);
  expect(all(go(world, 0.2, both), 'death')).toHaveLength(1);
  go(world, 0.5, LEFT);
  expect(states(world)[0]).toBe('raise');
});

test('two shields: one is up, the other bashes', () => {
  const world = fight([{ x: 5, left: 'roundShield', right: 'roundShield' }, { x: 6 }]);
  go(world, 0.3, LEFT);
  expect(all(go(world, 0.3, { hand: [true, true] }), 'down')).toMatchObject([{ who: 1 }]);
});

test('a strike and a bash that meet bounce off each other', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6, angle: facing, left: 'roundShield' }]);
  expect(all(tap(world, 0.3, RIGHT, LEFT), 'clash')).toHaveLength(1);
});

test('one can roll away from behind the shield', () => {
  const world = against('sword');
  expect(all(go(world, 0.1, null, { ...LEFT, ...ROLL }), 'roll')).toHaveLength(1);
});
