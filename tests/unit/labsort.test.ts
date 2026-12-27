import { expect, test } from 'vitest';
import { LANGUAGES } from '../../src/i18n';
import { sorted } from '../../src/labsort';
import { items as arena } from '../../src/view/lab';
import { items as movements } from '../../src/view/fighter/lab';
import { items as things } from '../../src/view/things/lab';

test('everything in the lab has a name in every language, and nothing is there twice', () => {
  const all = [...movements, ...arena, ...things], places = all.map(sorted);
  for (const [language, { lab }] of Object.entries(LANGUAGES)) for (const { thing, move } of places) {
    expect(lab.things[thing], `${language} ${thing}`).toBeTruthy();
    expect(lab.moves[move], `${language} ${move}`).toBeTruthy();
  }
  expect(new Set(places.map((p) => `${p.thing} ${p.move}`)).size).toBe(all.length);
});
