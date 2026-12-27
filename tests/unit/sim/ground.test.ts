import { expect, test } from 'vitest';
import { numbers, type World } from '../../../src/sim';
import { all, fight, go, JUMP, RIGHT, ROLL, states, tap, THROW_RIGHT, type Press, type Setup } from './help';

/** 1 lies on the ground, 0 stands next to them */
function lying(more: Setup[] = [], hands: Partial<Setup> = {}): World {
  const world = fight([{ x: 5, ...hands }, { x: 6 }, ...more]);
  Object.assign(world.fighters[1]!, { state: 'down', time: 0, lasts: numbers.DOWN });
  return world;
}
function pinned(more: Setup[] = [], hands: Partial<Setup> = {}): World {
  const world = lying(more, hands);
  go(world, 0.3, JUMP);
  expect(states(world).slice(0, 2)).toEqual(['pin', 'pinned']);
  return world;
}

test('whoever is down gets up after 1.2 s, and that takes another 0.4 s', () => {
  const world = lying();
  go(world, 1.1);
  expect(states(world)[1]).toBe('down');
  go(world, 0.2);
  expect(states(world)[1]).toBe('getup');
  go(world, 0.4);
  expect(states(world)[1]).toBe('free');
});

test('whoever is down can roll away after half a second, low like in every roll', () => {
  const world = lying();
  go(world, numbers.ROLL_UP - 0.2);
  expect(all(tap(world, 0.05, null, ROLL), 'roll')).toHaveLength(0);
  go(world, 0.2);
  expect(all(tap(world, 0.1, null, { ...ROLL, moveX: 1 }), 'roll')).toMatchObject([{ who: 1 }]);
  expect(world.fighters[1]).toMatchObject({ state: 'roll', low: true });
  go(world, 0.4);
  expect(states(world)[1]).toBe('free');
});

test('a blade kills on the ground as well, a punch does nothing there, and what flies passes above', () => {
  const sword = lying([], { right: 'sword' });
  expect(all(tap(sword, 0.4, RIGHT), 'death')).toHaveLength(1);
  const fist = lying();
  expect(all(tap(fist, 0.4, RIGHT), 'hit')).toHaveLength(0);
  const thrown = lying([], { right: 'spear' });
  expect(all(tap(thrown, 0.5, THROW_RIGHT), 'hit')).toHaveLength(0);
});

test('nobody is kept on the ground: whoever is getting up can be pushed, but not knocked down again', () => {
  const world = fight([{ x: 5, left: 'roundShield' }, { x: 6 }]);
  Object.assign(world.fighters[1]!, { state: 'getup', time: 0, lasts: 0.4 });
  const events = tap(world, 0.3, { hand: [true, false] });
  expect(all(events, 'hit')).toHaveLength(1);
  expect(all(events, 'down')).toHaveLength(0);
});

test('jumping on takes 0.25 s, only onto somebody who is down, and only in reach', () => {
  const world = lying();
  expect(all(go(world, 0.2, JUMP), 'jump')).toMatchObject([{ who: 0, on: 1 }]);
  expect(states(world)).toEqual(['jump', 'down']);
  go(world, 0.1);
  expect(states(world)).toEqual(['pin', 'pinned']);
  expect(world.fighters.map((f) => f.other)).toEqual([1, 0]);
  for (const [x, state] of [[6, 'free'], [6.5, 'down']] as const) {
    const other = fight([{ x: 5 }, { x }]);
    Object.assign(other.fighters[1]!, { state, lasts: 9 });
    expect(all(tap(other, 0.3, JUMP), 'jump')).toHaveLength(0);
  }
});

test('six punches, one every 0.35 s, kill. The one below cannot do anything, the one above has to get up', () => {
  const world = pinned(), struggle: Press = { moveX: 1, ...ROLL, hand: [true, true] };
  const events = go(world, (numbers.PIN.kills - 1) * numbers.PIN.every + 0.1, RIGHT, struggle);
  expect(all(events, 'punch').map((e) => e.left)).toEqual([5, 4, 3, 2, 1]);
  expect(states(world)).toEqual(['pin', 'pinned']);
  expect(all(go(world, 0.35, RIGHT, struggle), 'death')).toMatchObject([{ who: 1, by: 0, kind: 'fist' }]);
  expect(states(world)[0]).toBe('getup');
});

test('with a blade in the hand one blow is enough', () => {
  const world = pinned([], { right: 'sword' });
  expect(all(go(world, 0.4, RIGHT), 'death')).toMatchObject([{ who: 1, kind: 'sword' }]);
});

test('the roll button gets off: 0.5 s, and the one below comes free', () => {
  const world = pinned();
  tap(world, 0.1, ROLL);
  expect(states(world)).toEqual(['getup', 'getup']);
  go(world, 0.35);
  expect(states(world)).toEqual(['getup', 'free']);
  go(world, 0.2);
  expect(states(world)).toEqual(['free', 'free']);
});

test('whoever hits the one above frees the one below', () => {
  const world = pinned([{ x: 7.1, angle: Math.PI }]);
  expect(all(tap(world, 0.2, null, null, RIGHT), 'hit')).toMatchObject([{ who: 0, by: 2, kind: 'fist' }]);
  expect(states(world).slice(0, 2)).toEqual(['stagger', 'getup']);
  expect(world.fighters.map((f) => f.other)).toEqual([-1, -1, -1]);
});

test('a sword that kills the one above spares the one below', () => {
  const world = pinned([{ x: 7.1, angle: Math.PI, right: 'sword' }]);
  expect(all(tap(world, 0.3, null, null, RIGHT), 'death')).toMatchObject([{ who: 0, by: 2 }]);
  expect(states(world)[1]).toBe('getup');
});

test('a thrown spear hits the one above, not the one below', () => {
  const world = pinned([{ x: 10, angle: Math.PI, right: 'spear' }]);
  expect(all(tap(world, 0.8, null, null, THROW_RIGHT), 'death')).toMatchObject([{ who: 0, by: 2 }]);
  expect(states(world)[1]).not.toBe('pinned');
});

test('after 6 s without a kill both are apart', () => {
  const world = pinned();
  go(world, 5.8);
  expect(states(world)).toEqual(['pin', 'pinned']);
  go(world, 0.8);
  expect(states(world)).toEqual(['free', 'free']);
});

test('two jump onto the same one: the second comes too late', () => {
  const world = lying([{ x: 7 }]);
  go(world, 0.05, JUMP);
  go(world, 0.3, null, null, JUMP);
  expect(states(world)).toEqual(['pin', 'pinned', 'stagger']);
});
