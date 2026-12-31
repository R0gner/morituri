/** Full speed where one looks, slower to the side, clearly slower backwards, and no step in between */
import { expect, test } from 'vitest';
import { numbers, WEAPONS } from '../../../src/sim';
import { pace } from '../../../src/sim/fighter';
import { BLOCK, fight, go } from './help';

const DEG = Math.PI / 180;
/** Metres per second for somebody who looks to the right and goes so many degrees to the side of it */
function speed(degrees: number, more = {}, holds = {}): number {
  const world = fight([{ x: 5, ...holds }, { x: 15, y: 1 }]);
  go(world, 0.5, { ...more, lookX: 1, moveX: Math.cos(degrees * DEG), moveY: Math.sin(degrees * DEG) });
  return Math.hypot(world.fighters[0]!.vx, world.fighters[0]!.vy);
}

test('ahead, to the side, backwards', () => {
  expect(speed(0)).toBeCloseTo(numbers.WALK);
  for (const side of [90, -90]) expect(speed(side) / numbers.WALK).toBeCloseTo(0.85);
  expect(speed(180) / numbers.WALK).toBeCloseTo(0.65);
});
test('one even curve: always slower the further it is from ahead, and never by a jump', () => {
  const all = Array.from({ length: 181 }, (_, a) => pace(0, Math.cos(a * DEG), Math.sin(a * DEG))), steps = all.slice(1).map((v, i) => all[i]! - v);
  expect(Math.min(...steps)).toBeGreaterThan(0);
  expect(Math.max(...steps)).toBeLessThan(0.005);
  // A stick that is only tilted a little goes by its direction alone
  expect(pace(0, -0.2, 0)).toBeCloseTo(pace(0, -1, 0));
});
test('it counts with everything in the hands, and while blocking', () => {
  expect(speed(180, {}, { both: 'halberd' })).toBeCloseTo(WEAPONS.halberd.walk * 0.65);
  expect(speed(180, BLOCK, { left: 'roundShield' })).toBeCloseTo(WEAPONS.roundShield.shield!.walk * 0.65);
  expect(speed(0, BLOCK)).toBeCloseTo(numbers.WALK * numbers.SLOWED.block);
  // Much slower than without: less than half
  for (const holds of [{}, { left: 'roundShield' }, { left: 'largeShield' }, { right: 'sword' }, { both: 'halberd' }] as const) expect(speed(0, BLOCK, holds)).toBeLessThan(speed(0, {}, holds) * 0.4);
});
test('whoever has nothing to look with is as fast in every direction', () => {
  for (const way of [1, -1]) {
    const world = fight([{ x: 8 }, { x: 15, y: 1 }]);
    go(world, 0.3, { moveX: way });
    expect(Math.abs(world.fighters[0]!.vx)).toBeCloseTo(numbers.WALK);
  }
});
