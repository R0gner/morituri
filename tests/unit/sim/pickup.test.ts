/** One button takes things: a tap what there is room for, held the nearest thing in any case. It never strikes, and always does what the ring says. */
import { expect, test } from 'vitest';
import { between, createRng, handFor, hasRoom, numbers, random, WEAPON_KINDS, WEAPONS, wouldTake, type WeaponKind, type World } from '../../../src/sim';
import { all, BLOCK, fight, go, lay, STRIKE, TAKE, tap, type Press, type Setup } from './help';

const RUN: Press = { moveX: 1 }, REACH = numbers.PICKUP_REACH, AHEAD = REACH + numbers.PICKUP.ahead, LONG = numbers.PICKUP.swap + 0.05;
const kinds = (events: ReturnType<typeof tap>): string[] => all(events, 'pickup').map((e) => e.kind);
const offered = (world: World) => { const { tap: near, swap } = wouldTake(world, world.fighters[0]!); return [near?.kind, swap?.kind]; };
/** Somebody with this in the hands, and these things so far in front of them */
function among(holds: Omit<Setup, 'x'>, ...things: [WeaponKind, number][]): World {
  const world = fight([{ x: 5, ...holds }, { x: 15 }]);
  for (const [kind, x] of things) lay(world, kind, 5 + x);
  return world;
}

test('a weapon goes to the right hand, a shield to the left one, something for both hands into both', () => {
  for (const kind of WEAPON_KINDS) {
    const world = among({}, [kind, 0.5]);
    expect(kinds(tap(world, 0.1, TAKE))).toEqual([kind]);
    const { hands, shield } = WEAPONS[kind];
    expect(world.fighters[0]!.holds, kind).toEqual([hands === 2 || shield ? kind : null, shield ? null : kind]);
  }
});
test('the hand reaches further ahead than behind', () => {
  const world = among({}, ['sword', AHEAD - 0.05]);
  expect(offered(world)).toEqual(['sword', undefined]);
  world.things[0]!.x = 5 - AHEAD + 0.05;
  expect(offered(world)).toEqual([undefined, undefined]);
  world.things[0]!.x = 5 - REACH + 0.05;
  expect(offered(world)).toEqual(['sword', undefined]);
});
test('of two as near as each other the one ahead is taken', () => expect(kinds(tap(among({}, ['axe', -1], ['sword', 1]), 0.1, TAKE))).toEqual(['sword']));
test('a tap takes the nearest thing there is room for, past a nearer one', () => {
  const world = among({ right: 'sword' }, ['axe', 0.4], ['roundShield', 1]);
  expect(offered(world)).toEqual(['roundShield', 'axe']);
  expect(kinds(tap(world, 0.2, TAKE))).toEqual(['roundShield']);
  expect(world.fighters[0]!.holds).toEqual(['roundShield', 'sword']);
});
test('held it takes the nearest thing in any case, once, and what was in that hand falls', () => {
  const world = among({ right: 'sword', left: 'roundShield' }, ['axe', 0.4], ['largeShield', 1]);
  expect(kinds(go(world, numbers.PICKUP.swap - 0.03, TAKE))).toEqual([]);
  const events = go(world, 1.5, TAKE);
  expect(kinds(events)).toEqual(['axe']);
  expect(all(events, 'drop')).toMatchObject([{ kind: 'sword' }]);
  expect(world.fighters[0]!.holds).toEqual(['roundShield', 'axe']);
  expect(world.things.map((t) => t.kind).sort()).toEqual(['largeShield', 'sword']);
});
test('something for both hands needs both of them, and goes for whatever takes one', () => {
  const heavy = among({ left: 'roundShield', right: 'sword' }, ['halberd', 0.5]);
  expect(kinds(tap(heavy, 0.5, TAKE))).toEqual([]);
  expect(all(go(heavy, LONG, TAKE), 'drop').map((e) => e.kind)).toEqual(['roundShield', 'sword']);
  expect(heavy.fighters[0]!.holds).toEqual(['halberd', 'halberd']);
  const light = among({ both: 'halberd' }, ['roundShield', 0.5]);
  expect(offered(light)).toEqual([undefined, 'roundShield']);
  expect(all(go(light, LONG, TAKE), 'drop').map((e) => e.kind)).toEqual(['halberd']);
  expect(light.fighters[0]!.holds).toEqual(['roundShield', null]);
});
test('the same as in the hand is nothing to swap for', () => expect(offered(among({ right: 'sword' }, ['sword', 0.5]))).toEqual([undefined, undefined]));

test.each([0.1, 0.2, 0.35])('pressed %f s before it is in reach: taken as one comes there', (soon) => {
  const world = fight([{ x: 3 }, { x: 15 }]);
  go(world, 0.3, RUN);
  lay(world, 'sword', world.fighters[0]!.x + AHEAD + soon * numbers.WALK);
  expect(kinds([...go(world, 1 / 60, { ...RUN, ...TAKE }), ...go(world, 0.5, RUN)])).toEqual(['sword']);
});
test('a tap that found nothing takes nothing later', () => {
  const world = among({}, ['sword', 3]);
  tap(world, 0.45, TAKE);
  world.fighters[0]!.x = 7.5;
  expect(kinds(go(world, 0.5))).toEqual([]);
});
test('taking never strikes, and striking never takes', () => {
  const world = fight([{ x: 5 }, { x: 5.9 }]);
  lay(world, 'sword', 4.5);
  expect(kinds(tap(world, 0.5, STRIKE))).toEqual([]);
  const empty = fight([{ x: 5 }, { x: 5.9 }]);
  expect(go(empty, 0.6, TAKE).filter((e) => e.type === 'swing' || e.type === 'hit')).toEqual([]);
});
test('pressed in a roll: taken as soon as it is over', () => {
  const world = among({}, ['sword', numbers.ROLL.far]);
  go(world, 0.15, { roll: true });
  expect(kinds(tap(world, 0.6, TAKE))).toEqual(['sword']);
});
test('what falls can be taken, what flies cannot', () => {
  const world = among({}, ['sword', 0.5]), thing = world.things[0]!;
  Object.assign(thing, { mode: 'air', falls: 0.3, height: 1 });
  expect(offered(world)).toEqual(['sword', undefined]);
  thing.falls = 0;
  expect(offered(world)).toEqual([undefined, undefined]);
});
test('a box that opens in a moment: what comes out is taken', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  world.boxes = [{ x: 6, y: 5, inside: 'axe', opensIn: 0.25 }];
  expect(kinds(tap(world, 0.6, TAKE))).toEqual(['axe']);
});
test('across the edge, stuck in a wall, but not through one', () => {
  const edge = fight([{ x: 0.3 }, { x: 10 }]);
  lay(edge, 'sword', 19.2);
  expect(kinds(tap(edge, 0.1, TAKE))).toEqual(['sword']);
  const walls = [{ x: 6, y: 3, width: 0.5, height: 4 }];
  const stuck = fight([{ x: 5.4 }, { x: 15 }], { walls });
  lay(stuck, 'spear', 6);
  stuck.things[0]!.mode = 'stuck';
  expect(kinds(tap(stuck, 0.1, TAKE))).toEqual(['spear']);
  const behind = fight([{ x: 5.6 }, { x: 15 }], { walls });
  lay(behind, 'sword', 6.7);
  expect(offered(behind)).toEqual([undefined, undefined]);
});

test('over many places and hands: the button does what the ring says, tapped and held, and nothing when the ring says nothing', () => {
  const rng = createRng(73), any = <T>(list: readonly T[]): T => list[Math.floor(random(rng) * list.length)]!, seen = { tap: 0, swap: 0, both: 0, none: 0 };
  const shields = WEAPON_KINDS.filter((k) => WEAPONS[k].shield), weapons = WEAPON_KINDS.filter((k) => !WEAPONS[k].shield && WEAPONS[k].hands === 1), heavy = WEAPON_KINDS.filter((k) => WEAPONS[k].hands === 2);
  for (let i = 0; i < 1500; i++) {
    const holds: Omit<Setup, 'x'> = random(rng) < 0.25 ? { both: any(heavy) } : { left: random(rng) < 0.5 ? undefined : any(shields), right: random(rng) < 0.5 ? undefined : any(weapons) };
    const make = (): World => fight([{ x: 5, angle: between(createRng(i), -3, 3), ...holds }, { x: 15 }]), world = make(), held = make(), blocks = make();
    for (let n = Math.floor(random(rng) * 5); n > 0; n--) { const kind = any(WEAPON_KINDS), x = 5 + between(rng, -1.7, 1.7), y = 5 + between(rng, -1.7, 1.7); for (const w of [world, held, blocks]) lay(w, kind, x, y); }
    const me = world.fighters[0]!, { tap: near, swap } = wouldTake(world, me), had = [...me.holds];
    if (near) expect(hasRoom(me, near.kind)).toBe(true);
    if (swap) expect(hasRoom(me, swap.kind)).toBe(false);
    seen[near ? (swap ? 'both' : 'tap') : swap ? 'swap' : 'none']++;
    const taps = all(tap(world, 0.3, TAKE), 'pickup'), holdsOn = all(go(held, 0.6, TAKE), 'pickup'), expected = swap ?? near;
    expect(taps).toMatchObject(near ? [{ kind: near.kind, x: near.x, y: near.y, hand: handFor(near.kind) }] : []);
    expect(holdsOn).toMatchObject(expected ? [{ kind: expected.kind, x: expected.x, y: expected.y }] : []);
    if (!near) expect(world.fighters[0]!.holds).toEqual(had);
    expect(all(go(blocks, 0.6, { ...TAKE, ...BLOCK }), 'pickup')).toEqual([]);
  }
  expect(Math.min(...Object.values(seen)), JSON.stringify(seen)).toBeGreaterThan(40);
});
