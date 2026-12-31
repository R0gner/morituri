import { expect, test } from 'vitest';
import { arenaOf, createWorld, type GameEvent, type World } from '../../../src/sim';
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
function after(events: readonly GameEvent[], seconds = 3): number[][] {
  const worn = new WornOn(), w = world();
  worn.begin(3);
  worn.next(w, events, 0);
  for (let t = 0; t < seconds; t += 1 / 60) worn.next(w, [], 1 / 60);
  return [0, 1, 2].map((i) => [worn.of(i, 'blood'), worn.of(i, 'sand')].map((n) => Math.round(n * 100) / 100));
}

test('a round begins clean', () => { expect(after([])).toEqual([[0, 0], [0, 0], [0, 0]]); });
test('a kill leaves blood on both, and nothing on whoever is far away', () => {
  const [a, b, c] = after([death]);
  expect(a![0]).toBeGreaterThan(b![0]!);
  expect(b![0]).toBeGreaterThan(0.2);
  expect(b![1]).toBe(0);
  expect(c).toEqual([0, 0]);
});
test('whoever is hit bleeds, whoever rolls gets sand, more each time and never more than all', () => {
  expect(after([hit])[1]![0]).toBeGreaterThan(0.2);
  expect(after([roll])[2]).toEqual([0, 0.16]);
  expect(after([roll, roll])[2]![1]).toBeGreaterThan(after([roll])[2]![1]!);
  expect(after(new Array<GameEvent>(50).fill(roll))[2]![1]).toBe(1);
});
test('the same events give the same on every device, however many pictures it draws', () => {
  const few = new WornOn(), many = new WornOn(), w = world();
  for (const [worn, rate] of [[few, 30], [many, 165]] as const) {
    worn.begin(3);
    worn.next(w, [death, hit, roll], 0);
    for (let i = 0; i < rate / 5; i++) worn.next(w, [], 1 / rate);
  }
  for (const i of [0, 1, 2]) for (const kind of ['blood', 'sand'] as const) expect(few.of(i, kind)).toBeCloseTo(many.of(i, kind), 6);
});
test('it comes on slowly, and is gone with the next round', () => {
  const worn = new WornOn(), w = world();
  worn.begin(3);
  worn.next(w, [death], 1 / 60);
  expect(worn.of(0, 'blood')).toBeLessThan(0.1);
  worn.begin(3);
  worn.next(w, [], 1);
  expect(worn.of(0, 'blood')).toBe(0);
});
