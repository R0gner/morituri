/** Who may import what: the table in docs/architecture.md. */
import { dirname, join, normalize } from 'node:path';
import { expect, test } from 'vitest';
import { filesIn, read } from '../files';

const THREE = /^three($|\/)/, SDK = /^couchgames-sdk$/, NET = /^couchgames-sdk\/net$/, SCAN = /^qrcode-generator$/;
/** Folders in src/ and packages, besides the folder itself */
const MAY: Record<string, { folders: string[]; packages: RegExp[] }> = {
  sim: { folders: [], packages: [] },
  view: { folders: ['sim', 'landing', 'labitem', 'address', 'report', 'mood'], packages: [THREE] },
  sound: { folders: ['sim', 'labitem', 'i18n', 'audio', 'mood'], packages: [] },
  music: { folders: ['sim', 'labitem', 'i18n', 'audio'], packages: [] },
  ui: { folders: ['sim', 'labitem', 'i18n', 'input', 'names'], packages: [SCAN] },
  net: { folders: ['sim', 'names'], packages: [NET] },
  i18n: { folders: [], packages: [] },
  input: { folders: ['sim'], packages: [SDK] },
  lobby: { folders: ['sim'], packages: [SDK] },
  line: { folders: ['net', 'lobby', 'online'], packages: [NET] },
  room: { folders: ['net', 'line', 'people'], packages: [NET] },
  online: { folders: ['net', 'people'], packages: [NET] },
  mood: { folders: ['sim'], packages: [] },
  landing: { folders: ['sim'], packages: [] },
  ownnames: { folders: ['names'], packages: [] },
  names: { folders: [], packages: [] },
  aim: { folders: ['sim'], packages: [] },
  kept: { folders: ['sim'], packages: [] },
  labitem: { folders: [], packages: [] },
  audio: { folders: [], packages: [] },
  report: { folders: [], packages: [] },
};
/** The folder in src/, or the name of a file that lies directly in it */
const partOf = (path: string): string => path.split('/')[1]!.replace(/\.ts$/, '');

const imports = filesIn('src', /\.ts$/).flatMap((file) =>
  Array.from(read(file).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*'([^']+)'/g), ([, to]) => ({ file, to: to! })));

test('there are imports to look at', () => expect(imports.length).toBeGreaterThan(20));

test('everybody imports only what they may', () => {
  const wrong = imports.filter(({ file, to }) => {
    const part = partOf(file), rule = MAY[part];
    if (!to.startsWith('.')) return !(rule?.packages ?? []).some((p) => p.test(to));
    const target = partOf(normalize(join(dirname(file), to)));
    return !!rule && target !== part && !rule.folders.includes(target);
  });
  expect(wrong).toEqual([]);
});

test('nothing of the check gets into the page or the server', () => {
  expect([...filesIn('src', /\.ts$/), ...filesIn('server', /\.ts$/)].filter((file) => /couchgames-(check|sdk\/check)/.test(read(file)))).toEqual([]);
});

test('from outside the rules are only imported through their index', () => {
  const wrong = imports.filter(({ file, to }) => partOf(file) !== 'sim' && to.startsWith('.') && /^src\/sim\/(?!index$)/.test(normalize(join(dirname(file), to))));
  expect(wrong).toEqual([]);
});

test('only renderer.ts knows the old three', () => {
  expect(imports.filter(({ file, to }) => to === 'three' && file !== 'src/view/renderer.ts')).toEqual([]);
});

test('the rules know no page, no clock and no chance of their own', () => {
  const wrong = filesIn('src/sim', /\.ts$/).filter((file) => /\bMath\.random|\bDate\b|\bperformance\b|\bdocument\b|\bwindow\b|\bset(Timeout|Interval)\b/.test(read(file)));
  expect(wrong).toEqual([]);
});
