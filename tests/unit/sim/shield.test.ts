import { describe, expect, test } from 'vitest';
import { numbers, strikeOf, WEAPONS, type WeaponKind, type World } from '../../../src/sim';
import { all, BLOCK, fight, go, lay, LEFT, RIGHT, ROLL, states, tap, whole } from './help';

const facing = Math.PI;
/** 0 strikes with it, 1 stands in front with a round shield that is up already */
function against(right: 'sword' | 'axe' | 'spear', angle = facing): World {
  const world = fight([{ x: 5, right }, { x: 6.5, angle, left: 'roundShield' }]);
  go(world, 0.3, null, BLOCK);
  return world;
}
/** Everything for a moment, 1 holds the shield all the time */
const strike = (world: World, seconds = 0.3) => [...go(world, 1 / 60, RIGHT, BLOCK), ...go(world, seconds, null, BLOCK)];

test('a shield is up as long as the button is held, and one walks slowly behind it, slower still backwards', () => {
  const world = against('sword');
  expect(states(world)[1]).toBe('raise');
  const { x } = world.fighters[1]!;
  go(world, 1, null, { ...BLOCK, moveX: 1, lookX: -1 });
  expect(world.fighters[1]!.x - x).toBeGreaterThan(1.3);
  expect(world.fighters[1]!.x - x).toBeLessThan(1.5);
  go(world, 0.1);
  expect(states(world)[1]).toBe('free');
});

test('a strike from the front is stopped, and whoever struck staggers', () => {
  const world = against('sword'), events = strike(world, 0.2);
  expect(all(events, 'block')).toMatchObject([{ who: 1, by: 0, kind: 'sword', perfect: false, broken: false }]);
  expect(all(events, 'hit')).toHaveLength(0);
  expect(states(world)).toEqual(['stagger', 'raise']);
  go(world, 0.35, null, BLOCK);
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

test('heavy weapons break the block: the shield is gone, and whoever held it staggers for long, but stands', () => {
  const world = fight([{ x: 5, both: 'halberd' }, { x: 7, angle: facing, left: 'largeShield' }]);
  go(world, 0.3, null, BLOCK);
  expect(all(strike(world, 0.4), 'block')).toMatchObject([{ broken: true }]);
  expect(world.fighters[1]).toMatchObject({ state: 'stagger', lasts: numbers.STAGGER.broken });
  expect(world.fighters[1]!.holds).toEqual([null, null]);
});

test('raised at the last moment: even a heavy weapon is stopped, and the other one staggers for long', () => {
  const world = fight([{ x: 5, both: 'halberd' }, { x: 7, angle: facing, left: 'largeShield' }]);
  go(world, WEAPONS.halberd.strike.windup - 0.05, RIGHT);
  const events = go(world, 0.2, null, BLOCK);
  expect(all(events, 'block')).toMatchObject([{ perfect: true, broken: false }]);
  go(world, 0.3, null, BLOCK);
  expect(states(world)).toEqual(['stagger', 'raise']);
});

test('hammering on the button is no perfect block', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6.5, angle: facing, left: 'roundShield' }]);
  go(world, 0.2, null, BLOCK);
  go(world, WEAPONS.sword.strike.windup - 0.05, RIGHT);
  const events = go(world, 0.2, null, BLOCK);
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

test('the hand button of a shield only bashes, however long it is held', () => {
  const world = fight([{ x: 5, left: 'roundShield' }, { x: 6 }]);
  expect(all(go(world, 0.9, LEFT), 'swing')).toMatchObject([{ kind: 'roundShield' }]);
  expect(states(world)[0]).toBe('free');
});

test('nothing goes with a block: no strike, no throw, no bash, and nothing is picked up', () => {
  const world = fight([{ x: 5, left: 'roundShield' }, { x: 6.5 }, { x: 15 }]);
  lay(world, 'sword', 5.5);
  const events = go(world, 0.6, { ...BLOCK, hand: [true, true], throw: [true, true] });
  expect(states(world)[0]).toBe('raise');
  for (const type of ['swing', 'throw', 'pickup'] as const) expect(all(events, type), type).toHaveLength(0);
});

test('a strike cannot be broken off by blocking, and the block is there right after it', () => {
  const world = fight([{ x: 5, left: 'roundShield', right: 'sword' }, { x: 15 }]);
  go(world, 1 / 60, RIGHT);
  expect(all(go(world, whole('sword') - 2 / 60, BLOCK), 'swing')).toHaveLength(1);
  expect(states(world)[0]).toBe('strike');
  go(world, 0.1, BLOCK);
  expect(states(world)[0]).toBe('raise');
});

test('a strike and a bash that meet bounce off each other', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6, angle: facing, left: 'roundShield' }]);
  expect(all(tap(world, 0.3, RIGHT, LEFT), 'clash')).toHaveLength(1);
});

test('one can roll away from behind the shield', () => {
  const world = against('sword');
  expect(all(go(world, 0.1, null, { ...BLOCK, ...ROLL }), 'roll')).toHaveLength(1);
});

/** What a blow from each side does to somebody who has blocked for long, or has only just begun to */
const FRONT = Math.PI, SIDE = Math.PI / 2, BEHIND = 0;
function blow(kind: WeaponKind | null, has: WeaponKind | null, angle: number, sooner: number) {
  const shield = has === 'roundShield' || has === 'largeShield', both = has && WEAPONS[has].hands === 2 ? has : undefined, two = !!kind && WEAPONS[kind].hands === 2;
  const world = fight([{ x: 5, ...(two ? { both: kind } : kind ? { right: kind } : {}) }, { x: 6.1, angle, ...(both ? { both } : shield ? { left: has } : has ? { right: has } : {}) }]);
  const wait = strikeOf(kind).windup - sooner;
  if (wait < 0) go(world, -wait, null, BLOCK);
  if (wait > 0) go(world, wait, RIGHT);
  const events = go(world, Math.min(sooner, strikeOf(kind).windup) + 0.05, RIGHT, BLOCK), [hit] = all(events, 'hit'), [block] = all(events, 'block');
  return { hit: hit && (hit.kills ? 'kills' : 'hits'), perfect: block?.perfect, broken: block?.broken, one: world.fighters[0]!, other: world.fighters[1]! };
}
const LONG = 0.8;
describe('fists up', () => {
  test('stop a fist from the front, and whoever punched staggers', () => {
    expect(blow(null, null, FRONT, LONG)).toMatchObject({ hit: undefined, perfect: false, one: { state: 'stagger' }, other: { state: 'raise', fists: 0 } });
  });
  test('a bash only pushes', () => {
    const { hit, other } = blow('roundShield', null, FRONT, LONG);
    expect([hit, other.state]).toEqual([undefined, 'raise']);
    expect(other.vx).toBeGreaterThan(1);
  });
  test('a blade kills, also at the last moment', () => { for (const sooner of [LONG, 0.1]) expect(blow('sword', null, FRONT, sooner).hit).toBe('kills'); });
  test('from the side and from behind they are open', () => { for (const angle of [SIDE, -SIDE, BEHIND]) expect(blow(null, null, angle, LONG).hit).toBe('hits'); });
});
describe.each(['sword', 'spear', 'axe', 'greatsword', 'halberd', 'longSpear'] as const)('blocking with %s', (has) => {
  test('stops a fist at any time', () => expect(blow(null, has, FRONT, LONG)).toMatchObject({ hit: undefined, one: { state: 'stagger' }, other: { state: 'raise' } }));
  test('stops a blade only at the last moment: a parry', () => {
    for (const kind of ['sword', 'axe', 'halberd'] as const) {
      expect(blow(kind, has, FRONT, 0.12), kind).toMatchObject({ hit: undefined, perfect: true, broken: false, one: { state: 'stagger', lasts: numbers.STAGGER.perfect }, other: { state: 'raise' } });
      expect(blow(kind, has, FRONT, 0.2).hit, kind).toBe('kills');
    }
  });
  test('not from the side and from behind', () => { for (const angle of [SIDE, -SIDE, BEHIND]) expect(blow('sword', has, angle, 0.12).hit).toBe('kills'); });
});
test.each(['roundShield', 'largeShield'] as const)('%s stops fists, bashes and blades in front, and stays in the hand', (has) => {
  for (const kind of [null, 'stone', 'roundShield', 'sword', 'spear', 'longSpear'] as const) expect(blow(kind, has, FRONT, LONG), `${kind}`).toMatchObject({ hit: undefined, broken: false, other: { state: 'raise', holds: [has, null] } });
  for (const angle of [SIDE, -SIDE, BEHIND]) expect(blow('sword', has, angle, LONG).hit, `${angle}`).toBe('kills');
});
test('hammering on the button is no parry', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6.1, angle: FRONT, right: 'sword' }]);
  go(world, 0.1, null, BLOCK);
  go(world, 0.08, RIGHT);
  expect(all(go(world, 0.2, null, BLOCK), 'hit')).toMatchObject([{ kills: true }]);
});
test('only a shield stops what flies', () => {
  for (const [has, dies] of [['sword', true], [null, true], ['roundShield', false]] as const) {
    const world = fight([{ x: 5, right: 'spear' }, { x: 9, angle: FRONT, ...(has === 'roundShield' ? { left: has } : has ? { right: has } : {}) }]);
    go(world, 1, { throw: [false, true] }, BLOCK);
    expect(states(world)[1] === 'dead', `${has}`).toBe(dies);
  }
});
