import { expect, test } from 'vitest';
import { arenaOf, createWorld, type GameEvent, type World } from '../../../src/sim';
import { KINDS, type Kind } from '../../../src/view/near';
import { WornOn } from '../../../src/view/worn';

const world = (): World => {
  const w = createWorld({ arena: arenaOf('sands', 3), people: ['a', 'b', 'c'], seed: 1 });
  // a and b next to each other in the middle, c far away
  w.fighters.forEach((f, i) => Object.assign(f, { x: w.arena.width / 2 + [0, 1, 6][i]!, y: w.arena.height / 2 }));
  return w;
};
const death: GameEvent = { type: 'death', who: 0, by: 1, kind: 'sword', angle: 0, x: 0, y: 0 };
const hit: GameEvent = { type: 'hit', who: 1, by: 0, kind: 'sword', angle: 0, thrown: false, kills: false, x: 0, y: 0 };
const roll: GameEvent = { type: 'roll', who: 2, x: 0, y: 0 };
type Much = Record<Kind, number>;
function after(events: readonly GameEvent[], w = world()): [Much, Much, Much] {
  const worn = new WornOn(), of = (i: number): Much => Object.fromEntries(KINDS.map((kind) => [kind, Math.round(worn.of(i, kind) * 100) / 100])) as Much;
  worn.begin(3);
  worn.next(w, events, 0);
  for (let t = 0; t < 3; t += 1 / 60) worn.next(w, [], 1 / 60);
  return [of(0), of(1), of(2)];
}
const clean: Much = { sand: 0, blood: 0, wound: 0, behind: 0 };

test('a round begins clean', () => { expect(after([])).toEqual([clean, clean, clean]); });
test('whoever dies has the wound, whoever did it blood of others, and somebody far away nothing', () => {
  const [a, b, c] = after([death]);
  expect(a.wound + a.behind).toBe(1);
  expect(a.blood).toBe(0);
  expect(b).toEqual({ ...clean, blood: 0.34 });
  expect(c).toEqual(clean);
});
test('three kills are seen: each one more than the last', () => {
  const [one, two, three] = [1, 2, 3].map((n) => after(new Array<GameEvent>(n).fill(death))[1].blood) as [number, number, number];
  // The splashes in the picture begin at 0.20, 0.52 and 0.84 (KILLS in art/fighter/_nearPaint.py)
  expect(one).toBeGreaterThan(0.3);
  expect(one).toBeLessThan(0.52);
  expect(two).toBeGreaterThan(0.6);
  expect(two).toBeLessThan(0.84);
  expect(three).toBe(1);
});
test('the wound is where the blow came from', () => {
  const w = world(), looks = (angle: number): Much => { w.fighters[1]!.angle = angle; return after([hit], w)[1]; };
  // The blow goes to the right (angle 0): whoever looks to the left sees it coming
  expect(looks(Math.PI)).toEqual({ ...clean, wound: 0.45 });
  expect(looks(0)).toEqual({ ...clean, behind: 0.45 });
});
test('a fist leaves less than a blade, and the own blood does not add up', () => {
  const fist: GameEvent = { ...hit, kind: 'fist' }, sum = (m: Much): number => m.wound + m.behind;
  expect(sum(after([fist])[1])).toBeLessThan(sum(after([hit])[1]));
  expect(sum(after([hit, hit, fist])[1])).toBe(sum(after([hit])[1]));
});
test('whoever rolls gets sand, more each time and never more than all', () => {
  expect(after([roll])[2]).toEqual({ ...clean, sand: 0.16 });
  expect(after([roll, roll])[2].sand).toBeGreaterThan(0.3);
  expect(after(new Array<GameEvent>(50).fill(roll))[2].sand).toBe(1);
});
test('the same events give the same on every device, however many pictures it draws', () => {
  const few = new WornOn(), many = new WornOn(), w = world();
  for (const [worn, rate] of [[few, 30], [many, 165]] as const) {
    worn.begin(3);
    worn.next(w, [death, hit, roll], 0);
    for (let i = 0; i < rate / 5; i++) worn.next(w, [], 1 / rate);
  }
  for (const i of [0, 1, 2]) for (const kind of KINDS) expect(few.of(i, kind)).toBeCloseTo(many.of(i, kind), 6);
});
test('it comes on slowly, and is gone with the next round', () => {
  const worn = new WornOn(), w = world();
  worn.begin(3);
  worn.next(w, [death], 1 / 60);
  expect(worn.of(1, 'blood')).toBeLessThan(0.1);
  worn.begin(3);
  worn.next(w, [], 1);
  expect(worn.of(1, 'blood')).toBe(0);
});
