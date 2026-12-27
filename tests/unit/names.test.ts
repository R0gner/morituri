/** Names people type, and what stays of them on this device */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { cleanName, LONGEST } from '../../src/names';
import { PageRoster } from '../../src/people';
import { erased, typed } from '../../src/ui/person';

vi.mock('../../src/ui/dom', () => ({}));
vi.mock('../../src/ui/glyph', () => ({}));
let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
});
afterEach(() => { vi.unstubAllGlobals(); });

test('a name is one short line of things that can be seen', () => {
  expect(cleanName('  Ada \n  Lovelace the first ')).toBe('Ada Lovelace');
  expect(cleanName('\u202eevil\u200b\u0000')).toBe('evil');
  expect(cleanName('\u200b \t')).toBe('');
  expect(cleanName(`o${'\u0327'.repeat(30)}`).length).toBeLessThan(5);
  expect(cleanName('<b>x</b>')).toBe('<b>x</b>');
  expect(cleanName('\u00e4'.repeat(40))).toHaveLength(LONGEST);
});
test('with a controller capitals come by themselves, and it ends at the longest name', () => {
  let text = '';
  for (const c of 'anna-lea b') text = typed(text, c);
  expect(text).toBe('Anna-Lea B');
  for (const c of 'cdefgh') text = typed(text, c);
  expect(text).toHaveLength(LONGEST);
  expect(erased('Zo\u00e9')).toBe('Zo');
});
test('whoever comes with the same device is called the same again, unless somebody else is', () => {
  const plugged = new Set(['pad-0', 'pad-1']), evening = (): PageRoster => new PageRoster((d) => d === 'keys' || plugged.has(d)), first = evening();
  first.join('pad-0');
  first.join('keys');
  const [ada, ben] = first.people();
  first.rename(ada!.id, 'Ada');
  first.recolor(ada!.id);
  // Whoever has chosen nothing is nobody we know
  const next = evening();
  next.join('keys');
  next.join('pad-0');
  expect(next.people().map((p) => p.name)).toEqual([ben!.name === 'Flamma' ? expect.any(String) : 'Flamma', 'Ada']);
  expect(next.people()[1]!.color).toBe(ada!.color);
  const other = evening();
  other.join('pad-1');
  other.rename(other.people()[0]!.id, 'Ada');
  other.join('pad-0');
  expect(other.people()[1]!.name).not.toBe('Ada');
  expect(new Set(other.people().map((p) => p.color)).size).toBe(2);
});
test('nonsense that is kept does no harm', () => {
  for (const nonsense of ['{', 'null', '[]', '{"pad-0":null}', '{"pad-0":{"name":7,"color":"red"}}']) {
    kept.set('morituri-people', nonsense);
    const roster = new PageRoster(() => true);
    roster.join('pad-0');
    expect(roster.people()[0]).toMatchObject({ name: 'Flamma', color: '#d8402f' });
  }
});
