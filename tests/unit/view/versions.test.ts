import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { FIGURE } from '../../../src/view/near';
import { firstOf, fromAbove, sortedOut, staysWith, take, versions } from '../../../src/view/versions';

test('versions are found by the folder of their model, in order', () => {
  expect([...sortedOut(['/public/models/versions/spear/b.glb', '/public/models/versions/fighter/short-neck.glb', '/public/models/versions/spear/a.glb'])])
    .toEqual([['fighter', ['short-neck']], ['spear', ['a', 'b']]]);
});

test('the lab begins with what is seen from close by, and from above none of that is ever drawn', () => {
  expect(firstOf('fighter')).toBe(FIGURE);
  expect(versions.get('fighter')).toContain(FIGURE);
  expect(firstOf('sword')).toBe('near');
  expect(firstOf('nothing')).toBeNull();
  for (const name of versions.keys()) expect(fromAbove(name).filter((v) => v === 'near' || /^[A-C]$/.test(v))).toEqual([]);
});
test('whoever chooses the usual one keeps it', async () => {
  expect(staysWith('axe')).toBe('near');
  await take('axe', 'usual');
  expect(staysWith('axe')).toBeNull();
});
test.each(['A', 'B', 'C'])('gladiator %s can be the one, whatever there is besides is for A only', (name) => {
  expect(existsSync(`public/models/versions/fighter/${name}.glb`)).toBe(true);
  for (const kind of ['sand-skin', 'blood-skin', 'blood-gear', 'wound-skin', 'wound-gear', 'behind-skin', 'behind-gear']) expect(existsSync(`public/models/versions/fighter/${name}-${kind}.webp`)).toBe(name === 'A');
});
