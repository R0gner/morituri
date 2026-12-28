/** Our own SHA-256 against the one of Node. */
import { createHash } from 'node:crypto';
import { expect, test } from 'vitest';
import { digestOf } from '../../../src/net/digest';

test('it is the first half of SHA-256, for texts of every length and with every letter', () => {
  const texts = ['', 'k', '\u20ac\u00fc', ...Array.from({ length: 140 }, (_, i) => 'a0f9'.repeat(40).slice(0, i))];
  for (const text of texts) expect(digestOf(text), text).toBe(createHash('sha256').update(text).digest('hex').slice(0, 32));
});
