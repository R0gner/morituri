import { test } from 'vitest';
import { quarter } from './many';

test('many rounds, part 3 of 4', { timeout: 120_000 }, () => quarter(2));
