/** Close to what Math says here, and the same bits everywhere. */
import { expect, test } from 'vitest';
import * as own from '../../../src/net/math';

const angles = Array.from({ length: 4001 }, (_, i) => (i - 2000) * 0.0137);

test('as good as Math', () => {
  for (const a of angles) {
    expect(Math.abs(own.sin(a) - Math.sin(a))).toBeLessThan(1e-14);
    expect(Math.abs(own.cos(a) - Math.cos(a))).toBeLessThan(1e-14);
    const x = Math.cos(a) * (1 + Math.abs(a)), y = Math.sin(a) * 3;
    expect(Math.abs(own.atan2(y, x) - Math.atan2(y, x))).toBeLessThan(2e-15);
    expect(Math.abs(own.hypot(x, y) - Math.hypot(x, y))).toBeLessThan(1e-13);
    expect(Math.abs(own.asin(Math.sin(a)) - Math.asin(Math.sin(a)))).toBeLessThan(1e-7);
  }
});

test('the edges of the arc tangent are those of Math', () => {
  for (const y of [0, -0, 1, -1]) for (const x of [0, -0, 1, -1]) expect(Object.is(own.atan2(y, x), Math.atan2(y, x)), `${y} ${x}`).toBe(true);
});

test('the same bits as on the machine where this was written', () => {
  // All bits of many results in one number. If it changes, two versions of the game can no longer play with each other.
  const bits = new DataView(new ArrayBuffer(8));
  let sum = 0x811c9dc5;
  for (const a of angles) for (const v of [own.sin(a), own.cos(a), own.atan2(a, 1.7), own.hypot(a, 0.3)]) {
    bits.setFloat64(0, v);
    for (const at of [0, 4]) sum = Math.imul(sum ^ bits.getUint32(at), 0x01000193) >>> 0;
  }
  expect(sum).toBe(SUM);
});
const SUM = 2676863351;
