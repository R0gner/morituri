/** Close to what Math says here, and the same bits everywhere. */
import { expect, test } from 'vitest';
import * as own from '../../../src/sim/math';
import { filesIn, read } from '../../files';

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

test('a power is exact for whole numbers and close in between', () => {
  for (let n = 0; n < 100; n += 0.25) expect(Math.abs(own.power(0.95, n) / 0.95 ** n - 1)).toBeLessThan(5e-4);
  expect(own.power(0.5, 3)).toBe(0.125);
});

/** All of Math that the standard does not describe to the last bit, and powers */
const UNSURE = /\bMath\b(?!\.(?:abs|ceil|floor|imul|max|min|PI|round|sign|sqrt|trunc)\b)|\*\*/;
test('the rules use only what is the same in every browser', () => {
  for (const bad of ['Math.sin(1)', 'Math.hypot(1, 2)', '2 ** 3', 'const { cos } = Math;']) expect(bad).toMatch(UNSURE);
  const wrong = filesIn('src/sim', /\.ts$/).filter((file) => UNSURE.test(read(file).replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')));
  expect(wrong).toEqual([]);
});
