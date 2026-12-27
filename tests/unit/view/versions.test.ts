import { expect, test } from 'vitest';
import { sortedOut } from '../../../src/view/versions';

test('versions are found by the folder of their model, in order', () => {
  expect([...sortedOut(['/public/models/versions/spear/b.glb', '/public/models/versions/fighter/short-neck.glb', '/public/models/versions/spear/a.glb'])])
    .toEqual([['fighter', ['short-neck']], ['spear', ['a', 'b']]]);
});
