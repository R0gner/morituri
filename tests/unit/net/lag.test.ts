/** How long it takes until others see what somebody does, and how often a guess was wrong. MEASURE=1 plays long and prints all of it, SEEDS=10 other evenings. */
import { expect, test } from 'vitest';
import { NEAR } from './evening';
import { lag, LINES } from './lag';

const MEASURE = !!process.env['MEASURE'], from = Number(process.env['SEEDS'] ?? 0);
/** Milliseconds until others see a blow, metres of the farthest corrections, per cent of the time in which the picture waits */
const MOST = {
  'steady, over the server': { line: LINES.steady, near: null, blow: 84, far99: 0.12, waits: 0.1 },
  'usual, over the server': { line: LINES.usual, near: null, blow: 201, far99: 0.75, waits: 0.3 },
  'bad, over the server': { line: LINES.bad, near: null, blow: 284, far99: 1.4, waits: 2.5 },
  'usual, but one page computes in the same network': { line: LINES.usual, near: NEAR, blow: 84, far99: 0.12, waits: 0.1 },
  'bad, but one page computes in the same network': { line: LINES.bad, near: NEAR, blow: 84, far99: 0.12, waits: 0.1 },
};

test.each(Object.entries(MOST))('%s', (name, { line, near, blow, far99, waits }) => {
  const told = lag(line, { near, from, ...(MEASURE ? { runs: 10 } : { runs: 3, seconds: 30 }) });
  if (MEASURE) console.log(name, JSON.stringify(told));
  expect(told.blow).toBeLessThan(blow);
  expect(told.far99).toBeLessThan(far99);
  expect(told.waits).toBeLessThan(waits);
}, 200_000);
