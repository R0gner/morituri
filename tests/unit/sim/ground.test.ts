import { expect, test } from 'vitest';
import { numbers, type World } from '../../../src/sim';
import { all, fight, go, JUMP, RIGHT, ROLL, states, tap, THROW_RIGHT, type Press, type Setup } from './help';

/** Where 0 lands from 5 */
const LIES = 5 + numbers.JUMP.far;
/** 1 lies on the ground, 0 stands so far away that a jump ends there */
function lying(more: Setup[] = [], hands: Partial<Setup> = {}): World {
  const world = fight([{ x: 5, ...hands }, { x: LIES }, ...more]);
  Object.assign(world.fighters[1]!, { state: 'down', time: 0, lasts: numbers.DOWN });
  return world;
}
function pinned(more: Setup[] = [], hands: Partial<Setup> = {}): World {
  const world = lying(more, hands);
  go(world, 0.45, JUMP);
  expect(states(world).slice(0, 2)).toEqual(['pin', 'pinned']);
  return world;
}

test('whoever is down gets up after 2.6 s, and that takes another 0.4 s', () => {
  const world = lying();
  go(world, numbers.DOWN - 0.1);
  expect(states(world)[1]).toBe('down');
  go(world, 0.2);
  expect(states(world)[1]).toBe('getup');
  go(world, 0.4);
  expect(states(world)[1]).toBe('free');
});

test('whoever is down can roll away after a while, low like in every roll', () => {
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

/** Both get up, step by step: how far each goes in one step at most, until the first one is free */
function getOff(world: World): { most: number; ends: number } {
  const [f, o] = world.fighters, far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);
  go(world, 0.3);
  tap(world, 1 / 60, JUMP);
  expect(states(world).slice(0, 2)).toEqual(['getup', 'getup']);
  let most = 0, was = [{ ...f! }, { ...o! }];
  while (o!.state === 'getup') {
    go(world, 1 / 60);
    most = Math.max(most, far(f!, was[0]!), far(o!, was[1]!));
    was = [{ ...f! }, { ...o! }];
  }
  return { most, ends: far(f!, o!) };
}
test('two who get up from each other move apart evenly, both as far, whichever way they look', () => {
  for (const angle of [0, 1, -2]) {
    const world = pinned(), [f, o] = world.fighters;
    f!.angle = angle;
    Object.assign(f!, { x: o!.x, y: o!.y });
    const x = o!.x, y = o!.y, { most, ends } = getOff(world);
    expect(ends).toBeCloseTo(numbers.RADIUS * 2, 6);
    expect(most).toBeLessThan(0.05);
    // Whoever got off steps back
    expect([f!.x - x, f!.y - y]).toEqual([expect.closeTo(-Math.cos(angle) * numbers.RADIUS, 4), expect.closeTo(-Math.sin(angle) * numbers.RADIUS, 4)]);
    expect([o!.x - x, o!.y - y]).toEqual([expect.closeTo(Math.cos(angle) * numbers.RADIUS, 4), expect.closeTo(Math.sin(angle) * numbers.RADIUS, 4)]);
  }
});
test('with a wall behind one of them the other one goes the whole way, and nobody ends in the wall or in somebody else', () => {
  const world = pinned([{ x: LIES + 1.1, y: 5.3 }]), [f, o, third] = world.fighters;
  world.arena = { ...world.arena, walls: [{ x: o!.x - 1.5, y: 0, width: 1.1 - 0.02, height: 10 }] };
  expect(getOff(world).most).toBeLessThan(0.13);
  // The third one stands in the way and has to make room as well
  go(world, 0.1);
  expect(Math.hypot(f!.x - o!.x, f!.y - o!.y)).toBeGreaterThan(numbers.RADIUS * 2 - 0.02);
  const wall = world.arena.walls[0]!, right = wall.x + wall.width;
  for (const who of [f!, o!, third!]) expect(who.x - right).toBeGreaterThan(numbers.RADIUS - 1e-6);
  for (const who of [f!, o!]) expect(Math.hypot(who.x - third!.x, who.y - third!.y)).toBeGreaterThan(numbers.RADIUS * 2 - 0.02);
});

test('nobody is kept on the ground: whoever is getting up can be pushed, but not knocked down again', () => {
  const world = fight([{ x: 5, left: 'roundShield' }, { x: 6 }]);
  Object.assign(world.fighters[1]!, { state: 'getup', time: 0, lasts: 0.4 });
  const events = tap(world, 0.3, { hand: [true, false] });
  expect(all(events, 'hit')).toHaveLength(1);
  expect(all(events, 'down')).toHaveLength(0);
});

test('the jump: the same length and time every time, evenly, and straight on whatever is pressed', () => {
  for (const angle of [0, 1, 2.5]) {
    const world = fight([{ x: 5, angle }, { x: 15 }]), f = world.fighters[0]!, steps: number[] = [];
    expect(all(go(world, 1 / 60, JUMP), 'jump')).toMatchObject([{ who: 0 }]);
    expect(f).toMatchObject({ state: 'jump', lasts: numbers.JUMP.time });
    const from = { x: f.x, y: f.y };
    let was = { ...from };
    while (f.state === 'jump') {
      go(world, 1 / 60, { moveY: -1, lookX: -1 });
      steps.push(Math.hypot(f.x - was.x, f.y - was.y));
      was = { x: f.x, y: f.y };
    }
    expect(Math.hypot(f.x - from.x, f.y - from.y)).toBeCloseTo(numbers.JUMP.far, 5);
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(1e-9);
    expect(steps.length / 60).toBeCloseTo(numbers.JUMP.time, 5);
    expect(f.angle).toBe(angle);
  }
});

test('missed: one lies there for a moment, can be hit, and gets up', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 15 }]);
  expect(all(tap(world, 0.4, JUMP), 'lands')).toMatchObject([{ who: 0, on: -1 }]);
  expect(states(world)[0]).toBe('missed');
  go(world, 0.3, { ...ROLL, ...RIGHT });
  expect(states(world)[0]).toBe('missed');
  go(world, numbers.JUMP.missed - 0.3);
  expect(states(world)[0]).toBe('getup');
  go(world, numbers.GETUP);
  expect(world.fighters[0]).toMatchObject({ state: 'free', holds: [null, 'sword'] });
  const hit = fight([{ x: 5 }, { x: LIES + 1.4, angle: Math.PI, right: 'sword' }]);
  tap(hit, 0.35, JUMP);
  expect(all(tap(hit, 0.3, null, RIGHT), 'death')).toMatchObject([{ who: 0, by: 1 }]);
});

test('onto somebody who lies roughly there, also one who has missed. Not onto somebody who stands or is taken.', () => {
  const lands = (x: number, y: number, state: string): number => {
    const world = fight([{ x: 5 }, { x: 15 }]);
    Object.assign(world.fighters[1]!, { x, y, state, lasts: 9 });
    return all(tap(world, 0.4, JUMP), 'lands')[0]!.on;
  };
  const { near } = numbers.JUMP;
  for (const [x, y] of [[LIES, 5], [LIES + near - 0.05, 5], [LIES - near + 0.05, 5], [LIES, 5 + near - 0.05]] as const) expect(lands(x, y, 'down')).toBe(1);
  for (const [x, y] of [[LIES + near + 0.05, 5], [LIES - near - 0.05, 5], [LIES, 5 + near + 0.05]] as const) expect(lands(x, y, 'down')).toBe(-1);
  expect(lands(LIES, 5, 'missed')).toBe(1);
  expect(lands(LIES, 5, 'free')).toBe(-1);
});

test('the one above slides onto the one below, without a jump', () => {
  const world = fight([{ x: 5 }, { x: 15 }]), f = world.fighters[0]!;
  Object.assign(world.fighters[1]!, { x: LIES + 0.8, state: 'down', lasts: 9 });
  tap(world, numbers.JUMP.time + 2 / 60, JUMP);
  expect(states(world)).toEqual(['pin', 'pinned']);
  let was = f.x, most = 0;
  for (let i = 0; i < 9; i++) { go(world, 1 / 60); most = Math.max(most, f.x - was); was = f.x; }
  expect(f.x).toBeCloseTo(LIES + 0.8, 9);
  expect(most).toBeLessThan(0.2);
});

test('the button that jumps also gets up, but not while one still hammers on it', () => {
  const world = lying();
  for (let i = 0; i < 10; i++) tap(world, 0.05, JUMP);
  expect(states(world)).toEqual(['pin', 'pinned']);
  go(world, 0.2);
  tap(world, 0.1, JUMP);
  expect(states(world)).toEqual(['getup', 'getup']);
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
  go(world, numbers.PIN.stays);
  tap(world, 0.1, ROLL);
  expect(states(world)).toEqual(['getup', 'getup']);
  go(world, 0.35);
  expect(states(world)).toEqual(['getup', 'free']);
  go(world, 0.2);
  expect(states(world)).toEqual(['free', 'free']);
});

test('whoever hits the one above frees the one below', () => {
  const world = pinned([{ x: LIES + 1.1, angle: Math.PI }]);
  expect(all(tap(world, 0.2, null, null, RIGHT), 'hit')).toMatchObject([{ who: 0, by: 2, kind: 'fist' }]);
  expect(states(world).slice(0, 2)).toEqual(['stagger', 'getup']);
  expect(world.fighters.map((f) => f.other)).toEqual([-1, -1, -1]);
});

test('a sword that kills the one above spares the one below', () => {
  const world = pinned([{ x: LIES + 1.1, angle: Math.PI, right: 'sword' }]);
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
  const world = lying([{ x: LIES + numbers.JUMP.far, angle: Math.PI }]);
  go(world, 0.05, JUMP);
  go(world, 0.35, null, null, JUMP);
  expect(states(world)).toEqual(['pin', 'pinned', 'missed']);
});
