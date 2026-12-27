/** The languages, and how code is written. */
import { expect, test } from 'vitest';
import { LANGUAGES } from '../../src/i18n';
import { filesIn, read } from '../files';

const flat = (value: unknown, path = ''): [string, unknown][] =>
  value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => flat(v, `${path}.${k}`)) : [[path, value]];
const english = flat(LANGUAGES['en']);

test.each(Object.entries(LANGUAGES))('%s has every text, and none is empty', (_, texts) => {
  const all = flat(texts);
  expect(all.map(([path]) => path).sort()).toEqual(english.map(([path]) => path).sort());
  expect(all.filter(([, v]) => typeof v === 'string' && !v.trim())).toEqual([]);
});

test.each(Object.entries(LANGUAGES))('%s has the same places to fill in', (_, texts) => {
  const places = (v: unknown): string[] => (typeof v === 'string' ? (v.match(/\{\w+\}/g) ?? []).sort() : []);
  const there = new Map(flat(texts));
  expect(english.filter(([path, v]) => places(v).join() !== places(there.get(path)).join())).toEqual([]);
});

const code = [...filesIn('src', /\.(ts|css)$/), ...filesIn('tests', /\.ts$/)];

test('no emojis and no symbols, pictures are SVG', () => {
  expect(code.filter((file) => /[\u2190-\u2bff\u{1f000}-\u{1faff}\ufe0f]/u.test(read(file)))).toEqual([]);
});

test('no chains of conditions, use tables, switch or early returns', () => {
  const chain = new RegExp(['else', 'if\\b'].join('\\s+'));
  expect(code.filter((file) => chain.test(read(file)))).toEqual([]);
});
