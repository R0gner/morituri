/** Taking something from the ground. Each of these was a press next to a weapon that did nothing, or a punch into the air (#50). */
import { expect, test } from 'vitest';
import { numbers, wouldTake } from '../../../src/sim';
import { all, fight, go, lay, LEFT, RIGHT, states, tap, type Press } from './help';

const RUN: Press = { moveX: 1 }, REACH = numbers.PICKUP_REACH, AHEAD = REACH + numbers.PICKUP.ahead;
const kinds = (events: ReturnType<typeof tap>): string[] => all(events, 'pickup').map((e) => e.kind);

test('the hand reaches further ahead than behind', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  lay(world, 'sword', 5 + AHEAD - 0.05);
  expect(wouldTake(world, world.fighters[0]!, 0)?.kind).toBe('sword');
  world.things[0]!.x = 5 - AHEAD + 0.05;
  expect(wouldTake(world, world.fighters[0]!, 0)).toBeNull();
  world.things[0]!.x = 5 - REACH + 0.05;
  expect(wouldTake(world, world.fighters[0]!, 0)?.kind).toBe('sword');
});

test('of two as near as each other the one ahead is taken', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  lay(world, 'axe', 4);
  lay(world, 'sword', 6);
  expect(kinds(tap(world, 0.1, RIGHT))).toEqual(['sword']);
});

test.each([0.1, 0.2, 0.35])('pressed %f s before it is in reach: taken as one comes there, no punch', (soon) => {
  const world = fight([{ x: 3 }, { x: 15 }]);
  go(world, 0.3, RUN);
  lay(world, 'sword', world.fighters[0]!.x + AHEAD + soon * numbers.WALK);
  const events = [...go(world, 1 / 60, { ...RUN, ...RIGHT }), ...go(world, 0.5, RUN)];
  expect(kinds(events)).toEqual(['sword']);
  expect(all(events, 'swing')).toEqual([]);
});

test('just out of reach there is no punch into the air, but one at somebody who is there', () => {
  const alone = fight([{ x: 5 }, { x: 15 }]);
  lay(alone, 'sword', 5 + AHEAD + 0.3);
  expect(all(tap(alone, 0.6, RIGHT), 'swing')).toEqual([]);
  expect(states(alone)[0]).toBe('free');
  const met = fight([{ x: 5 }, { x: 6.2 }]);
  lay(met, 'sword', 5 - REACH - 0.3);
  expect(all(tap(met, 0.6, RIGHT), 'swing')).toHaveLength(1);
});

test('a press that found nothing does not become a punch later', () => {
  const world = fight([{ x: 5 }, { x: 10 }]);
  lay(world, 'sword', 5 - REACH - 0.3);
  tap(world, 0.25, RIGHT);
  world.fighters[1]!.x = 6;
  expect(all(go(world, 0.5), 'swing')).toEqual([]);
});

test('pressed in a roll: taken as soon as it is over', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  lay(world, 'sword', 5 + numbers.ROLL.far);
  go(world, 0.15, { roll: true });
  expect(kinds(tap(world, 0.6, RIGHT))).toEqual(['sword']);
});

test('what falls can be taken, what flies cannot', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  lay(world, 'sword', 5.5);
  const thing = world.things[0]!;
  Object.assign(thing, { mode: 'air', falls: 0.3, height: 1 });
  expect(wouldTake(world, world.fighters[0]!, 0)).toBe(thing);
  thing.falls = 0;
  expect(wouldTake(world, world.fighters[0]!, 0)).toBeNull();
});

test('a box that opens in a moment: what comes out is taken', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  world.boxes = [{ x: 6, y: 5, inside: 'axe', opensIn: 0.25 }];
  const events = tap(world, 0.6, RIGHT);
  expect(kinds(events)).toEqual(['axe']);
  expect(all(events, 'swing')).toEqual([]);
});

test('across the edge, stuck in a wall, but not through one', () => {
  const edge = fight([{ x: 0.3 }, { x: 10 }]);
  lay(edge, 'sword', 19.2);
  expect(kinds(tap(edge, 0.1, LEFT))).toEqual(['sword']);
  const walls = [{ x: 6, y: 3, width: 0.5, height: 4 }];
  const stuck = fight([{ x: 5.4 }, { x: 15 }], { walls });
  lay(stuck, 'spear', 6);
  stuck.things[0]!.mode = 'stuck';
  expect(kinds(tap(stuck, 0.1, LEFT))).toEqual(['spear']);
  const behind = fight([{ x: 5.6 }, { x: 15 }], { walls });
  lay(behind, 'sword', 6.7);
  expect(wouldTake(behind, behind.fighters[0]!, 0)).toBeNull();
});

test('something for both hands comes last while the other hand holds something, and both buttons at once do not strike with it', () => {
  const world = fight([{ x: 5, left: 'roundShield' }, { x: 15 }]);
  lay(world, 'greatsword', 5.3);
  lay(world, 'sword', 6.2);
  expect(wouldTake(world, world.fighters[0]!, 1)?.kind).toBe('sword');
  const bare = fight([{ x: 5 }, { x: 15 }]);
  lay(bare, 'greatsword', 5.5);
  const events = tap(bare, 0.6, { hand: [true, true] });
  expect(kinds(events)).toEqual(['greatsword']);
  expect(all(events, 'swing')).toEqual([]);
});
