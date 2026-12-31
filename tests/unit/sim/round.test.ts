import { expect, test } from 'vitest';
import { arenaOf, createWorld, leave, numbers, WEAPONS, type World } from '../../../src/sim';
import { all, FIELD, fight, go, lay, STRIKE, states, tap } from './help';

const round = (people: number, seed = 1): World => {
  const world = createWorld({ arena: arenaOf('sands', people), people: Array.from({ length: people }, (_, i) => `p${i}`), seed });
  go(world, numbers.RISE + 1 / 60);
  expect(world.phase).toBe('fight');
  return world;
};
/** A fight in which 1 has just died and 0 stands far away from the third */
const oneOut = (): World => {
  const world = fight([{ x: 5 }, { x: 10, y: 2 }, { x: 15 }]);
  Object.assign(world.fighters[1]!, { state: 'dead' });
  return world;
};

test('boxes open after 3, 9 and 14 s: shields, blades, something heavy in the middle', () => {
  const world = round(4), kinds = (seconds: number): string[] => all(go(world, seconds), 'box').map((e) => e.kind);
  expect(kinds(2.9)).toEqual([]);
  const first = kinds(0.2), second = kinds(6), third = kinds(5);
  // One of each for everybody, and the same for both sides
  for (const [found, of] of [[first, ['roundShield', 'largeShield']], [second, ['sword', 'spear', 'axe']]] as const) {
    expect(found).toHaveLength(4);
    for (const kind of found) expect(of).toContain(kind);
    expect(found.slice(0, 2)).toEqual(found.slice(2));
  }
  expect(third).toHaveLength(1);
  expect(WEAPONS[third[0] as 'halberd'].hands).toBe(2);
  expect(world.things).toHaveLength(9);
});

test('later there are more only as long as somebody would not find a blade or a shield', () => {
  const world = round(4);
  go(world, 15);
  expect(all(go(world, 20), 'box')).toHaveLength(0);
  // Beside the hatches: nothing comes where something lies
  for (const t of world.things) t.y += 1.4;
  const { things } = world, isShield = (t: { kind: string }): boolean => t.kind.includes('Shield');
  for (const missing of [true, false]) {
    world.things = things.filter((t) => isShield(t) !== missing);
    const [box] = all(go(world, 8), 'box');
    expect(isShield(box!) === missing || WEAPONS[box!.kind].hands === 2).toBe(true);
  }
});

test('boxes never open on an occupied hatch, wait quietly if all are full, and slide off anything dropped in the last second', () => {
  // 1. Occupied by a weapon or fallen fighter before commit: moves to a free hatch
  const world = fight([{ x: 1, y: 1 }, { x: 15, y: 8 }]);
  const [middle, second] = world.arena.boxes;
  lay(world, 'stone', middle!.x, middle!.y);
  world.boxes = [{ x: middle!.x, y: middle!.y, inside: 'greatsword', opensIn: 2.6 }];
  const moved = all(go(world, 3), 'box');
  expect(moved).toHaveLength(1);
  expect([moved[0]!.x, moved[0]!.y]).not.toEqual([middle!.x, middle!.y]);

  // 2. All hatches occupied (by weapons or fallen/dead fighters): waits above 2.4 s without trembling until one is free
  const full = fight([{ x: 1, y: 1 }, { x: 15, y: 8 }, { x: second!.x, y: second!.y }]);
  full.fighters[2]!.state = 'dead';
  for (const b of full.arena.boxes) if (b !== second) lay(full, 'stone', b.x, b.y);
  full.boxes = [{ x: middle!.x, y: middle!.y, inside: 'sword', opensIn: 2.6 }];
  expect(all(go(full, 3), 'box')).toHaveLength(0);
  expect(full.boxes[0]!.opensIn).toBeGreaterThan(2.4);
  // Free the middle hatch: now it commits and opens after ~2.4 s
  full.things = full.things.filter((t) => t.x !== middle!.x || t.y !== middle!.y);
  expect(all(go(full, 2.6), 'box')).toMatchObject([{ x: middle!.x, y: middle!.y, kind: 'sword' }]);

  // 3. Dropped onto the hatch in the last second (already trembling): opens on schedule and slides the old thing off to the side
  const late = fight([{ x: 1, y: 1 }, { x: 15, y: 8 }]);
  late.boxes = [{ x: middle!.x, y: middle!.y, inside: 'axe', opensIn: 0.5 }];
  lay(late, 'stone', middle!.x, middle!.y);
  const old = late.things[0]!;
  expect(all(go(late, 0.55), 'box')).toMatchObject([{ x: middle!.x, y: middle!.y, kind: 'axe' }]);
  // Wait for the slid stone to land
  go(late, 0.25);
  expect(old.mode).toBe('ground');
  expect(Math.abs(old.x - middle!.x) > 0.8 || Math.abs(old.y - middle!.y) > 0.5).toBe(true);
});

test('a shield nobody took keeps no blade waiting: it opens on time and the shield lies beside it (#73)', () => {
  const world = fight([{ x: 1, y: 1 }, { x: 15, y: 8 }]), [, place] = world.arena.boxes;
  lay(world, 'roundShield', place!.x, place!.y);
  world.boxes = [{ x: place!.x, y: place!.y, inside: 'sword', opensIn: 2.6 }];
  expect(all(go(world, 2.65), 'box')).toMatchObject([{ x: place!.x, y: place!.y, kind: 'sword' }]);
  go(world, 0.3);
  const [shield] = world.things;
  expect([shield!.kind, shield!.mode]).toEqual(['roundShield', 'ground']);
  expect(Math.abs(shield!.x - place!.x) > 0.8 || Math.abs(shield!.y - place!.y) > 0.5).toBe(true);
});

test('nobody stands in the hole of a lift: whoever is there is pushed off gently as it opens, whoever runs stops at its edge, and it is floor again when the weapon is there', () => {
  const { LIFT } = numbers, [middle] = FIELD.boxes, { x, y } = { ...middle!, y: 5 }, arena = { boxes: [{ x, y }] };
  const inHole = (f: { x: number; y: number }): boolean => Math.abs(f.x - x) < LIFT.x && Math.abs(f.y - y) < LIFT.y;
  const world = fight([{ x: x + 0.05, y: y + 0.05 }, { x: x - 3, y: y + 0.02 }], arena);
  world.boxes = [{ x, y, inside: 'sword', opensIn: 2 }];
  let most = 0;
  for (let i = 0; i < 60 * 1.95; i++) {
    const was = { ...world.fighters[0]! };
    go(world, 1 / 60, null, { moveX: 1 });
    const [stood, runs] = world.fighters;
    most = Math.max(most, Math.hypot(stood!.x - was.x, stood!.y - was.y));
    if (world.boxes[0]!.opensIn < LIFT.up) expect([inHole(stood!), inHole(runs!)]).toEqual([false, false]);
  }
  expect(most * 60).toBeLessThan(3);
  expect(most).toBeGreaterThan(0);
  expect(states(world)).toEqual(['free', 'free']);
  go(world, 0.4, null, { moveX: 1 });
  expect(inHole(world.fighters[1]!)).toBe(true);
});

test('few people get places far from each other', () => {
  for (let seed = 0; seed < 20; seed++) {
    const [a, b] = round(2, seed).fighters;
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThan(8);
  }
});

test('the dead move a mark that all can see and throw stones: 0.8 s of shadow, then whoever stands there staggers', () => {
  const world = oneOut();
  go(world, 1, null, { moveX: -1 });
  expect(world.fighters[1]!.mark!.x).toBeCloseTo(1, 0);
  Object.assign(world.fighters[1]!.mark!, { x: 5.3, y: 5 });
  expect(all(tap(world, 0.5, null, STRIKE), 'stoneThrown')).toHaveLength(0);   // the first one only after 2 s
  go(world, 0.6);
  expect(all(tap(world, 0.7, null, STRIKE), 'stoneThrown')).toMatchObject([{ from: 1, landsIn: 0.8, kind: 'stone', x: 5.3 }]);
  expect(states(world)[0]).toBe('free');
  const events = go(world, 0.2);
  expect(all(events, 'stoneLands')).toHaveLength(1);
  expect(all(events, 'hit')).toMatchObject([{ who: 0, by: 1, kind: 'stone', kills: false }]);
  expect(states(world)[0]).toBe('stagger');
  go(world, numbers.STAGGER.stone);
  expect(states(world)[0]).toBe('free');
  expect(world.things).toMatchObject([{ kind: 'stone', mode: 'ground' }]);
  expect(all(tap(world, 3.2, null, STRIKE), 'stoneThrown')).toHaveLength(0);
  go(world, 0.6);
  expect(all(tap(world, 0.1, null, STRIKE), 'stoneThrown')).toHaveLength(1);
});

test('whoever is hit by a stone keeps what they hold, cannot strike for a moment, and is spared by the next ones', () => {
  const world = fight([{ x: 5, right: 'sword', left: 'roundShield' }, { x: 10, y: 2 }, { x: 15 }]), stone = (): void => { world.stones.push({ x: 5, y: 5, from: 1, landsIn: 1 / 60, kind: 'stone' }); };
  Object.assign(world.fighters[1]!, { state: 'dead' });
  stone();
  expect(all(go(world, 1 / 60), 'hit')).toHaveLength(1);
  expect(all(tap(world, numbers.STAGGER.stone - 0.05, STRIKE), 'swing')).toHaveLength(0);
  expect(world.fighters[0]!.holds).toEqual(['roundShield', 'sword']);
  go(world, 1);
  Object.assign(world.fighters[0]!, { x: 5, y: 5 });
  stone();
  expect(all(go(world, 0.1), 'hit')).toHaveLength(0);
  go(world, numbers.AGAIN.spared);
  Object.assign(world.fighters[0]!, { x: 5, y: 5 });
  stone();
  expect(all(go(world, 0.1), 'hit')).toHaveLength(1);
});

test('a stone frees nobody from the ground and holds nobody there', () => {
  const world = fight([{ x: 5 }, { x: 10, y: 2 }, { x: 15 }]);
  Object.assign(world.fighters[1]!, { state: 'dead' });
  Object.assign(world.fighters[0]!, { state: 'down', time: 0, lasts: 1 });
  world.stones.push({ x: 5, y: 5, from: 1, landsIn: 0.1, kind: 'stone' });
  expect(all(go(world, 0.5), 'hit')).toHaveLength(0);
  expect(states(world)[0]).toBe('down');
});

test.each([[3, 5], [4, 5], [6, 4], [8, 3]])('with %i people the dead throw every %i s', (people, seconds) => {
  const world = fight(Array.from({ length: people }, (_, i) => ({ x: 1 + i * 2 })));
  Object.assign(world.fighters[0]!, { state: 'dead', mark: { x: 1, y: 1, again: 0 } });
  tap(world, 0.1, STRIKE);
  expect(world.fighters[0]!.mark!.again).toBeCloseTo(seconds - 0.1, 1);
});

test('a stone can be dodged by walking', () => {
  const world = oneOut();
  world.fighters[1]!.mark = { x: 5, y: 5, again: 0 };
  expect(all([...tap(world, 0.1, null, STRIKE), ...go(world, 0.9, { moveY: 1 })], 'hit')).toHaveLength(0);
});

test('after 60 s spears come from the stands, more and more, and they kill', () => {
  const world = fight([{ x: 5 }, { x: 10 }, { x: 15 }]);
  world.nextSpear = numbers.SPEARS_AFTER;
  expect(all(go(world, 59.9), 'stoneThrown')).toHaveLength(0);
  const events = go(world, 60);
  const thrown = all(events, 'stoneThrown');
  expect(thrown[0]).toMatchObject({ from: -1, kind: 'spear' });
  expect(all(events, 'death')[0]).toMatchObject({ by: -1, kind: 'spear' });
  expect(world.phase).toBe('over');
});

test('whoever leaves dies without a killer, and what they held falls down', () => {
  const world = fight([{ x: 5, right: 'sword' }, { x: 10 }, { x: 15 }]);
  leave(world, 'p0');
  leave(world, 'nobody');
  const events = go(world, 1 / 60);
  expect(all(events, 'death')).toMatchObject([{ who: 0, by: -1 }]);
  expect(all(events, 'drop')).toMatchObject([{ kind: 'sword' }]);
  expect(all(events, 'twoLeft')).toHaveLength(1);
  leave(world, 'p1');
  expect(all(go(world, 1 / 60), 'roundOver')).toMatchObject([{ winner: 2 }]);
  leave(world, 'p2');                               // the winner may go, the round stays theirs
  go(world, 0.1);
  expect([world.winner, world.fighters[2]!.state]).toEqual([2, 'free']);
});

test('whoever sits on somebody and leaves frees them, and leaving while the platforms rise works as well', () => {
  const world = fight([{ x: 5 }, { x: 5 + numbers.JUMP.far }, { x: 15 }]);
  Object.assign(world.fighters[1]!, { state: 'down', time: 0, lasts: 1 });
  go(world, 0.4, { jump: true });
  leave(world, 'p0');
  go(world, 1 / 60);
  expect(states(world).slice(0, 2)).toEqual(['dead', 'getup']);
  const early = createWorld({ arena: arenaOf('sands', 3), people: ['a', 'b', 'c'], seed: 1 });
  leave(early, 'b');
  go(early, numbers.RISE + 0.1);
  expect(states(early)).toEqual(['free', 'dead', 'free']);
});

test('no more than 24 things lie around', () => {
  const world = fight([{ x: 5 }, { x: 15 }]);
  for (let i = 0; i < 40; i++) world.stones.push({ x: 10, y: 1, from: 1, landsIn: 0.1, kind: 'stone' });
  go(world, 0.2);
  expect(world.things).toHaveLength(numbers.MOST_THINGS);
});
