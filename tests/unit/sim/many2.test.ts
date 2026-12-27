import { test } from 'vitest';
import { quarter } from './many';

test('many rounds, part 2 of 4', { timeout: 120_000 }, () => quarter(1));
