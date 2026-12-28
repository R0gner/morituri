import { expect, test } from 'vitest';
import { lag, LINES } from './lag';

test.each(Object.entries(LINES))('%s', (name, line) => {
  const told = lag(line);
  if (process.env['MEASURE']) console.log(name, JSON.stringify(told));
  expect(told.blow).toBeGreaterThan(0);
}, 200_000);
