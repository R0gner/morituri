import { expect, test } from 'vitest';
import { fillFor } from '../../../src/ui/bots';

test('one bot more or fewer, as long as there is room and somebody to fight', () => {
  expect(fillFor(1, 3, 1, 8)).toBe(5);
  expect(fillFor(1, 3, -1, 8)).toBe(3);
  expect(fillFor(1, 7, 1, 8)).toBe(null);
  // Nobody fights alone
  expect(fillFor(1, 1, -1, 8)).toBe(null);
  // No bots at all, also when more people come
  expect(fillFor(2, 1, -1, 8)).toBe(0);
  expect(fillFor(2, 0, -1, 8)).toBe(null);
  expect(fillFor(3, 0, 1, 8)).toBe(4);
});
