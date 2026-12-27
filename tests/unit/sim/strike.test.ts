import { expect, test } from 'vitest';
import { numbers, shelter, WEAPONS } from '../../../src/sim';
import { all, before, fight, go, lay, LEFT, RIGHT, ROLL, states, tap, whole } from './help';

const facing = Math.PI;

test('a sword kills with one strike, after its windup and not before', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6.6, angle: facing }, { x: 15 }]);
  tap(world, before('sword'), RIGHT);
  expect(states(world)[1]).toBe('free');
  const events = go(world, 0.05);
  expect(all(events, 'swing')).toMatchObject([{ who: 0, kind: 'sword' }]);
  expect(all(events, 'hit')).toMatchObject([{ who: 1, by: 0, kind: 'sword', thrown: false, kills: true }]);
  expect(all(events, 'death')).toMatchObject([{ who: 1, by: 0, kind: 'sword', angle: 0 }]);
});

test('whoever has just lost their device is not hit, for a moment', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6.6, angle: facing }, { x: 15 }]);
  shelter(world, 'p1');
  expect(all(tap(world, 0.5, RIGHT), 'hit')).toEqual([]);
  expect(states(world)[1]).toBe('free');
  go(world, numbers.SAFE - 0.4);
  tap(world, 0.5, RIGHT);
  expect(states(world)[1]).toBe('dead');
});

test('nobody is hit out of reach, behind the back or behind a wall', () => {
  const swing = (x: number, angle: number, walls = [] as { x: number; y: number; width: number; height: number }[]): string => {
    const world = fight([{ x: 5, angle, right: 'sword' }, { x }], { walls });
    tap(world, 0.5, RIGHT);
    return states(world)[1]!;
  };
  const far = 5 + WEAPONS.sword.strike.reach + numbers.RADIUS;
  expect(swing(far - 0.05, 0)).toBe('dead');
  expect(swing(far + 0.05, 0)).toBe('free');
  expect(swing(6.8, Math.PI)).toBe('free');
  expect(swing(6.8, 0, [{ x: 5.8, y: 3, width: 0.1, height: 4 }])).toBe('free');
});

test('a strike reaches through an open edge', () => {
  const world = fight([{ x: 0.5, angle: Math.PI, right: 'sword' }, { x: 19 }]);
  tap(world, 0.3, RIGHT);
  expect(states(world)[1]).toBe('dead');
});

test('a spear reaches further than a sword, but only straight ahead', () => {
  const poke = (x: number, y: number): string => {
    const world = fight([{ x: 5, right: 'spear' }, { x, y }]);
    tap(world, 0.5, RIGHT);
    return states(world)[1]!;
  };
  const far = 5 + WEAPONS.sword.strike.reach + numbers.RADIUS + 0.1;
  expect(poke(far, 5)).toBe('dead');
  expect(poke(6.5, 6.2)).toBe('free');
});

test('whoever dies in the step in which they kill still kills: nobody gets the round', () => {
  const world = fight([{ x: 5, right: 'spear' }, { x: 6.5, y: 5, right: 'spear' }, { x: 5, y: 6.5, angle: -Math.PI / 2, right: 'spear' }]);
  world.fighters[1]!.angle = (3 * Math.PI) / 4;       // 0 hits 1, 1 hits 2, 2 hits 0
  const events = tap(world, 0.3, RIGHT, RIGHT, RIGHT);
  expect(all(events, 'death')).toHaveLength(3);
  expect(all(events, 'roundOver')).toMatchObject([{ winner: -1 }]);
  expect([world.phase, world.winner]).toEqual(['over', -1]);
});

test('one is left: the round is over, and nobody is hurt any more', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6.5 }, { x: 15 }]);
  expect(all(tap(world, 0.3, RIGHT), 'twoLeft')).toHaveLength(1);
  Object.assign(world.fighters[2]!, { x: 6.5 });
  go(world, 0.5);
  expect(all(tap(world, 0.3, RIGHT), 'roundOver')).toMatchObject([{ winner: 0 }]);
  expect(world.winner).toBe(0);
});

test('a button pressed up to 0.12 s too early still counts, an earlier one does not', () => {
  const again = (after: number): number => {
    const world = fight([{ x: 5, right: 'sword' }, { x: 15 }]);
    tap(world, after, RIGHT);
    return all(tap(world, 0.4, RIGHT), 'swing').length;
  };
  expect(again(whole('sword') - 0.1)).toBe(1);
  expect(again(whole('sword') - 0.16)).toBe(0);
});

test('strikes one after the other are a row, after a break it begins again', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 15 }]);
  tap(world, whole('sword') + 0.05, RIGHT);
  tap(world, whole('sword') + 0.05, RIGHT);
  expect(world.fighters[0]!.combo).toBe(1);
  go(world, numbers.ROW + 0.1);
  tap(world, 0.1, RIGHT);
  expect(world.fighters[0]!.combo).toBe(0);
});

test('an empty hand picks up the nearest thing in reach, into that hand', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  lay(world, 'axe', 5.9);
  lay(world, 'sword', 5.3);
  expect(all(tap(world, 0.1, LEFT), 'pickup')).toMatchObject([{ who: 0, kind: 'sword', hand: 0 }]);
  tap(world, 0.1, RIGHT);
  expect(world.fighters[0]!.holds).toEqual(['sword', 'axe']);
  expect(world.things).toHaveLength(0);
});

test('something for both hands makes the other hand drop what it holds, but only if nothing else lies there', () => {
  const world = fight([{ x: 5, left: 'sword' }, { x: 15 }]);
  lay(world, 'greatsword', 5.3);
  lay(world, 'axe', 5.9);
  tap(world, 0.1, RIGHT);
  expect(world.fighters[0]!.holds).toEqual(['sword', 'axe']);
  const other = fight([{ x: 5, left: 'sword' }, { x: 15 }]);
  lay(other, 'greatsword', 5.3);
  expect(all(tap(other, 0.6, RIGHT), 'drop')).toMatchObject([{ kind: 'sword' }]);
  expect(other.fighters[0]!.holds).toEqual(['greatsword', 'greatsword']);
  expect(other.things).toMatchObject([{ kind: 'sword', mode: 'ground' }]);
});

test('two weapons that meet bounce off each other, nobody is hurt', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 6.8, angle: facing, right: 'axe' }]);
  const events = [...go(world, 3 / 60, null, RIGHT), ...go(world, 0.2, RIGHT)];
  expect(all(events, 'clash')).toHaveLength(1);
  expect(all(events, 'hit')).toHaveLength(0);
  expect(states(world)).toEqual(['stagger', 'stagger']);
  go(world, 0.25);
  expect(states(world)).toEqual(['free', 'free']);
});

test('whoever is a hair quicker has not won yet: a strike that would come 0.08 s later meets it as well', () => {
  const later = (steps: number): number => {
    const world = fight([{ x: 5, right: 'sword' }, { x: 6.8, angle: facing, right: 'sword' }]);
    return all([...go(world, steps / 60, RIGHT), ...go(world, 0.3, RIGHT, RIGHT)], 'clash').length;
  };
  expect([0, 2, 4].map(later)).toEqual([1, 1, 1]);
  expect(later(7)).toBe(0);
});

test('a punch pushes, the third within 1.5 s knocks down', () => {
  const world = fight([{ x: 5 }, { x: 5.9, right: 'sword' }]);
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    const hits = all(tap(world, 0.4, RIGHT), 'hit');
    expect(hits).toMatchObject([{ kind: 'fist', kills: false }]);
    seen.push(states(world)[1]!);
    world.fighters[1]!.x = 5.9;
  }
  expect(seen).toEqual(['free', 'free', 'down']);
  expect(world.fighters[1]!.holds).toEqual([null, null]);
  expect(world.things).toMatchObject([{ kind: 'sword' }]);
});

test('three punches with long breaks knock nobody down', () => {
  const world = fight([{ x: 5 }, { x: 5.9 }]);
  for (let i = 0; i < 3; i++) { tap(world, 0.9, RIGHT); world.fighters[1]!.x = 5.9; }
  expect(states(world)[1]).toBe('free');
});

test('a punch interrupts a slow strike', () => {
  const world = fight([{ x: 5 }, { x: 5.9, angle: facing, both: 'greatsword' }]);
  const events = [...go(world, 0.1, null, RIGHT), ...tap(world, 0.4, RIGHT)];
  expect(all(events, 'swing')).toMatchObject([{ kind: 'fist' }]);
  expect(states(world)).toEqual(['free', 'free']);
});

test('a roll goes 2.6 m in 0.45 s, low at first, and the next one has to wait', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  tap(world, 0.3, ROLL);
  expect(world.fighters[0]!.low).toBe(true);
  go(world, 0.05);
  expect(world.fighters[0]!.low).toBe(false);
  go(world, 0.25);
  expect(world.fighters[0]!.x).toBeGreaterThan(7.5);
  expect(world.fighters[0]!.x).toBeLessThan(7.9);
  expect(all(tap(world, 0.1, ROLL), 'roll')).toHaveLength(0);
  go(world, 0.1);
  expect(all(tap(world, 0.1, ROLL), 'roll')).toHaveLength(1);
});

test('whoever holds something for both hands is slower', () => {
  const world = fight([{ x: 2, both: 'halberd' }, { x: 2, y: 8 }]);
  go(world, 1, { moveX: 1 }, { moveX: 1 });
  const [a, b] = world.fighters.map((f) => f.x - 2);
  expect(b! - a!).toBeGreaterThan(0.4);
  expect(WEAPONS.halberd.walk).toBe(4);
});

test('whoever leans on a wall or a corner stands still there', () => {
  const world = fight([{ x: 5 }, { x: 15, y: 8 }], { walls: [{ x: 7, y: 0, width: 0.5, height: 10 }, { x: 0, y: 6, width: 7, height: 0.5 }] });
  go(world, 1, { moveX: 1, moveY: 1 });
  for (let i = 0; i < 60; i++) {
    go(world, 1 / 60, { moveX: 1, moveY: 1 });
    expect(world.fighters[0]!.x).toBeCloseTo(6.6, 6);
    expect(world.fighters[0]!.y).toBeCloseTo(5.6, 6);
  }
});

test('a wall and a column stop feet, an open edge does not', () => {
  const world = fight([{ x: 5, y: 5 }, { x: 5, y: 8 }, { x: 19, y: 2 }], {
    walls: [{ x: 7, y: 4, width: 0.5, height: 2 }], columns: [{ x: 8, y: 8, radius: 1, low: false }],
  });
  go(world, 1, { moveX: 1 }, { moveX: 1 }, { moveX: 1 });
  expect(world.fighters[0]!.x).toBeCloseTo(6.6, 3);
  expect(world.fighters[1]!.x).toBeCloseTo(6.6, 3);
  expect(world.fighters[2]!.x).toBeLessThan(4);
});
