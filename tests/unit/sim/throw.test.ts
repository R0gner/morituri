import { expect, test } from 'vitest';
import { read, write } from '../../../src/net/copy';
import { createStage } from '../../../src/net/stage';
import { numbers, WEAPON_KINDS, WEAPONS, type Thing, type WeaponKind, type World } from '../../../src/sim';
import { all, BLOCK, fight, go, LEFT, RIGHT, ROLL, states, tap, THROW_RIGHT, type Setup } from './help';

const facing = Math.PI;
const two = (kind: WeaponKind, other: Setup): World => fight([WEAPONS[kind].hands === 2 ? { x: 5, both: kind } : { x: 5, right: kind }, other]);
const flying = (world: World): Thing => world.things.find((t) => t.mode === 'air')!;
/** What flies passes above both */
const outOfTheWay = (world: World): void => world.fighters.forEach((f) => Object.assign(f, { state: 'down', time: 0, lasts: 99 }));
/** Steps until it is so far from somebody */
function until(world: World, who: number, far: number): void {
  for (let i = 0; i < 300; i++) {
    const t = flying(world), f = world.fighters[who]!;
    if (t && Math.hypot(t.x - f.x, t.y - f.y) <= far) return;
    go(world, 1 / 60);
  }
  throw new Error('It never came');
}

test('a spear flies with its point first and kills', () => {
  const world = two('spear', { x: 10 }), events = tap(world, 0.6, THROW_RIGHT);
  expect(all(events, 'throw')).toMatchObject([{ who: 0, kind: 'spear' }]);
  expect(all(events, 'hit')).toMatchObject([{ who: 1, by: 0, kind: 'spear', thrown: true, kills: true }]);
  expect(world.fighters[0]!.holds).toEqual([null, null]);
});

test('nothing in the hand: nothing is thrown', () => {
  const world = fight([{ x: 5 }, { x: 10 }]);
  expect(tap(world, 0.5, THROW_RIGHT)).toEqual([]);
});

test('a sword turns: the blade half kills, the other half knocks down, and only the distance decides', () => {
  const outcome = (x: number): boolean => {
    const world = two('sword', { x }), hit = all(tap(world, 1.2, THROW_RIGHT), 'hit')[0]!;
    // It has turned three times per second on its way
    const turned = ((x - 5 - numbers.RADIUS - numbers.FLIGHT.radius) / WEAPONS.sword.throw.speed) * numbers.TURNS % 1;
    if (Math.abs(turned - 0.25) > 0.06 && Math.abs(turned - 0.75) > 0.06) expect(hit.kills, `at ${x}`).toBe(turned < 0.25 || turned > 0.75);
    expect(states(world)[1]).toBe(hit.kills ? 'dead' : 'down');
    return hit.kills;
  };
  const kills = Array.from({ length: 80 }, (_, i) => outcome(6 + i * 0.1)).filter(Boolean).length;
  expect(kills).toBeGreaterThan(28);
  expect(kills).toBeLessThan(52);
});

test('a thrown shield only knocks down', () => {
  const world = two('roundShield', { x: 9 });
  expect(all(tap(world, 0.6, THROW_RIGHT), 'hit')).toMatchObject([{ kills: false }]);
  expect(states(world)[1]).toBe('down');
});

test('nothing jumps through somebody, however fast it is', () => {
  for (let i = 0; i < 60; i++) {
    const world = two('spear', { x: 8 + i * 0.03, y: 5.4 });
    world.things.push({ id: 99, kind: 'spear', mode: 'air', x: 6, y: 5, vx: numbers.FLIGHT.fastest, vy: 0, height: 1.2, angle: 0, spin: 0, owner: 0, crossed: 0, falls: 0, into: -1, passed: [1] });
    world.things[0]!.passed = [];
    expect(all(go(world, 0.3), 'hit'), `${i}`).toHaveLength(1);
  }
});

test('it steers a little towards whoever is in front, but never turns round', () => {
  const thrownAt = (y: number, x = 11): number => {
    const world = two('spear', { x, y });
    return all(tap(world, 0.8, THROW_RIGHT), 'hit').length;
  };
  expect(thrownAt(6.5)).toBe(1);
  expect(thrownAt(9.9)).toBe(0);
  const behind = two('spear', { x: 3 });
  tap(behind, 0.4, THROW_RIGHT);
  expect(flying(behind).vy).toBe(0);
});

test('a roll lets it pass, and it does not steer to them again until the next edge', () => {
  const world = two('spear', { x: 10, angle: Math.PI / 2 });
  tap(world, 1 / 60, THROW_RIGHT);
  until(world, 1, 1.5);
  const events = tap(world, 0.3, null, { ...ROLL, moveX: -1 });
  expect(all(events, 'hit')).toHaveLength(0);
  expect(flying(world).passed).toEqual([1]);
  while (flying(world).crossed < 1) go(world, 1 / 60);
  expect(flying(world)).toMatchObject({ crossed: 1, passed: [] });
});

test('an open edge makes it faster, and from then on it can hit the one who threw it', () => {
  const world = two('spear', { x: 10, y: 0 });
  const events = tap(world, 1.8, THROW_RIGHT);
  expect(all(events, 'edge')).toHaveLength(1);
  expect(all(events, 'death')).toMatchObject([{ who: 0, by: 0, kind: 'spear' }]);
});

test('after five edges it comes down, and everybody can take it', () => {
  const world = two('spear', { x: 5, y: 0 });
  tap(world, 0.3, THROW_RIGHT);
  outOfTheWay(world);
  let fastest = 0;
  const events = [];
  for (let i = 0; i < 600 && flying(world); i++) { fastest = Math.max(fastest, flying(world).vx); events.push(...go(world, 1 / 60)); }
  expect(all(events, 'edge')).toHaveLength(5);
  expect(fastest).toBeCloseTo(WEAPONS.spear.throw.speed * numbers.FLIGHT.faster ** 4, 0);
  expect(world.things).toMatchObject([{ mode: 'ground', height: 0 }]);
  expect(world.things[0]!.x).toBeLessThan(3.5);
});

test('a spear sticks in a wall and can be pulled out, a sword falls before it', () => {
  const walls = [{ x: 9, y: 0, width: 0.5, height: 10 }];
  for (const kind of ['spear', 'sword'] as const) {
    const world = fight([{ x: 5, right: kind }, { x: 15 }], { walls }), sticks = kind === 'spear';
    expect(all(tap(world, 1, THROW_RIGHT), 'wall')).toMatchObject([{ kind, sticks }]);
    expect(world.things).toMatchObject([{ mode: sticks ? 'stuck' : 'ground' }]);
    expect(world.things[0]!.x).toBeLessThan(9);
    world.fighters[0]!.x = world.things[0]!.x - 0.9;
    tap(world, 0.1, RIGHT);
    expect(world.fighters[0]!.holds[1]).toBe(kind);
  }
});

test('a column stops what flies as well', () => {
  const world = fight([{ x: 5, right: 'axe' }, { x: 12 }], { columns: [{ x: 9, y: 5, radius: 0.8, low: false }] });
  expect(all(tap(world, 1, THROW_RIGHT), 'wall')).toHaveLength(1);
  expect(states(world)[1]).toBe('free');
});

test('a broken column stops feet, but neither a spear nor a sword', () => {
  const columns = [{ x: 6.2, y: 5, radius: 0.45, low: true }];
  const thrown = fight([{ x: 4.5, right: 'spear' }, { x: 10 }], { columns });
  expect(all(tap(thrown, 0.9, THROW_RIGHT), 'death')).toHaveLength(1);
  const near = fight([{ x: 5.3, right: 'sword' }, { x: 7.1 }], { columns });
  go(near, 0.5, { moveX: 1 });
  expect(near.fighters[0]!.x).toBeCloseTo(5.35, 3);
  expect(all(tap(near, 0.4, RIGHT), 'death')).toHaveLength(1);
});

test('a strike whose active time meets it knocks it away, a fist does not', () => {
  const strike = (right?: WeaponKind) => {
    const world = two('spear', { x: 12, angle: facing, right });
    tap(world, 1 / 60, THROW_RIGHT);
    until(world, 1, right ? 4.2 : 3);
    return all(tap(world, 0.5, null, { ...RIGHT }), 'deflect').length;
  };
  expect(strike('sword')).toBe(1);
  expect(strike()).toBe(0);
});

test('an empty hand catches it at the last moment, not earlier and not from behind', () => {
  const grab = (far: number, angle = facing): World => {
    const world = two('spear', { x: 12, angle });
    tap(world, 1 / 60, THROW_RIGHT);
    until(world, 1, far);
    const events = tap(world, 0.4, null, LEFT);
    expect(all(events, 'catch').length + all(events, 'death').length).toBe(1);
    return world;
  };
  expect(grab(1.2).fighters[1]).toMatchObject({ state: 'free', holds: ['spear', null] });
  expect(grab(1.2).things).toHaveLength(0);
  expect(states(grab(2.8))[1]).toBe('dead');
  expect(states(grab(1.2, 0))[1]).toBe('dead');
});

test('a shield that is up already saves the life and stays in the hand, unless it is an axe or something heavy', () => {
  for (const [kind, stays] of [['spear', true], ['sword', true], ['longSpear', true], ['roundShield', true], ['stone', true], ['axe', false], ['greatsword', false], ['halberd', false]] as const) {
    const world = two(kind, { x: 9, angle: facing, left: 'largeShield' });
    go(world, 0.2, null, BLOCK);
    const events = go(world, 0.75, THROW_RIGHT, BLOCK);
    expect(all(events, 'block'), kind).toMatchObject([{ who: 1, by: 0, perfect: false }]);
    expect(all(events, 'hit'), kind).toHaveLength(0);
    expect(world.fighters[1]!.holds, kind).toEqual([stays ? 'largeShield' : null, null]);
  }
});

test('a shield raised at the last moment sends it back, faster, and it hits the one who threw it', () => {
  const world = two('spear', { x: 12, angle: facing, left: 'roundShield' });
  tap(world, 1 / 60, THROW_RIGHT);
  until(world, 1, 1.4);
  expect(all(go(world, 0.1, null, BLOCK), 'block')).toMatchObject([{ perfect: true }]);
  expect(flying(world).vx).toBeCloseTo(-WEAPONS.spear.throw.speed * numbers.BACK);
  expect(all(go(world, 0.6, null, BLOCK), 'death')).toMatchObject([{ who: 0, by: 1, kind: 'spear' }]);
});

test('everything can be thrown and lies somewhere in the end', () => {
  for (const kind of WEAPON_KINDS) {
    const world = two(kind, { x: 5, y: 0 });
    tap(world, 0.35, THROW_RIGHT);
    outOfTheWay(world);
    world.quiet = -Infinity;                        // nobody meets here, but the edge stays open
    go(world, 15);
    expect(world.things, kind).toMatchObject([{ kind, mode: 'ground' }]);
  }
});

test('what kills is in whoever died of it until somebody picks it up, and says so over the net', () => {
  const world = two('spear', { x: 10 });
  tap(world, 0.1, THROW_RIGHT);
  go(world, 0.2);
  expect(flying(world).into).toBe(-1);
  go(world, 1.2);
  expect(states(world)[1]).toBe('dead');
  expect(world.things[0]).toMatchObject({ mode: 'ground', into: 1, spin: 0 });
  const stage = { ...createStage(), arena: 'sands', world: { ...world, events: [] } };
  expect(read(write(stage)).world!.things).toEqual(world.things);
  // Lying around it is as free to take as anything else
  const [me] = world.fighters, [spear] = world.things;
  Object.assign(world, { phase: 'fight' });
  Object.assign(me!, { x: spear!.x - 0.5, y: spear!.y, state: 'free' });
  tap(world, 0.2, { hand: [false, true] });
  expect(me!.holds[1]).toBe('spear');
  expect(world.things).toEqual([]);
});

test('what knocks down is in nobody', () => {
  const world = two('roundShield', { x: 9 });
  tap(world, 1, THROW_RIGHT);
  expect(states(world)[1]).not.toBe('dead');
  expect(world.things[0]!.into).toBe(-1);
});
