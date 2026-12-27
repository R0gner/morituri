/** What #lab=speed says in the end: numbers and words only, no page. */
import type { t } from './i18n';

type Words = ReturnType<typeof t>['speed'];
/** So quick are half, 95 of 100 and 99 of 100 pictures, in milliseconds */
export type Three = readonly [number, number, number];
/** renderer: as in ?renderer=, body: a version of the figure, null: that of the game */
export interface Run { renderer: string; body: string | null }
export interface Measured {
  way: string;
  /** What it was drawn with in the end, as in ?renderer=: a device may refuse what was asked for */
  which: string;
  picture: Three;
  processor: Three;
  pictures: number;
  seconds: number;
  /** Pictures that took more than one and a half of the screen's */
  late: number;
  /** Milliseconds from picture to picture while nothing is drawn */
  screen: number;
  chosen: 'low' | 'middle' | 'high';
  quality: 'low' | 'middle' | 'high';
  field: string;
  /** The page was not seen in the meantime */
  away: boolean;
  lost: boolean;
}
/** measured: null if it did not come to an end */
export interface Result { run: Run; measured: Measured | null }
/** faults: what src/report.ts has kept */
export interface Device { faults: string; chip: string; gpu: string; soft: boolean; browser: string; page: string; day: string }

const PARTS = [0.5, 0.95, 0.99] as const;
export function threeOf(list: readonly number[]): Three {
  const sorted = [...list].sort((a, b) => a - b);
  return PARTS.map((part) => sorted[Math.floor(sorted.length * part)] ?? 0) as unknown as Three;
}
/** Names of what draws without a graphics chip */
export const isSoft = (chip: string): boolean => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(chip);
/** The same picture made again and again: the renderer alone, then the other bodies with the one the game takes */
export const allRuns = (bodies: readonly string[]): Run[] => [...['', 'webgl', 'old'].map((renderer) => ({ renderer, body: null })), ...bodies.map((body) => ({ renderer: '', body }))];
/** Where there is no WebGPU the first one was the same as the second */
export const isTwice = (run: Run, done: readonly Result[]): boolean =>
  run.renderer === 'webgl' && !run.body && done.some((d) => !d.run.renderer && !d.run.body && d.measured?.way === 'webgl' && d.measured.which !== 'old');

const fill = (text: string, by: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_, name: string) => String(by[name]));
const ms = (three: Three): string => three.map((n) => n.toFixed(1)).join(' / ');
const drawnWith = (m: Measured, words: Words): string => (m.way === 'webgpu' ? words.webgpu : m.which === 'old' ? words.old : words.webgl);

function linesOf({ run, measured: m }: Result, words: Words): string[] {
  const body = run.body ? words.bodies[run.body] ?? run.body : words.usual;
  if (!m) return [`${words.asked[run.renderer] ?? run.renderer}, ${body}`, `  ${words.broken}`];
  return [
    `${drawnWith(m, words)}, ${body}`,
    `  ${fill(words.times, { picture: ms(m.picture), processor: ms(m.processor) })}`,
    `  ${fill(words.counted, { n: m.pictures, seconds: m.seconds.toFixed(0), late: m.late, field: m.field, quality: words.quality[m.quality] })}`,
  ];
}
/** What is known to be bad, in words that say what to do about it */
function warnings(device: Device, results: readonly Result[], words: Words): string[] {
  const all = results.flatMap(({ measured }) => measured ?? []), some = (test: (m: Measured) => boolean): boolean => all.some(test);
  return [
    device.soft && words.soft,
    some((m) => m.lost) && words.lost,
    !device.soft && some((m) => m.picture[0] > m.screen * 1.5) && words.behind,
    some((m) => m.quality !== m.chosen) && words.lowered,
    some((m) => m.away) && words.away,
  ].filter((line): line is string => !!line);
}
export function told(device: Device, results: readonly Result[], words: Words): string {
  const screen = results.find((r) => r.measured)?.measured?.screen, bad = warnings(device, results, words);
  return [
    `Morituri, ${words.title}, ${device.day}`,
    ...(bad.length ? ['', ...bad] : []),
    '',
    ...(results.length ? [...results.flatMap((r) => linesOf(r, words)), '', words.legend, ''] : []),
    `${words.chip}: ${device.chip}`,
    `WebGPU: ${device.gpu || words.none}`,
    `${words.browser}: ${device.browser}`,
    `${words.page}: ${device.page}`,
    ...(screen ? [`${words.screen}: ${fill(words.rate, { n: Math.round(1000 / screen) })}`] : []),
    '',
    `${words.faults}: ${device.faults ? '' : words.noFaults}`.trim(),
    ...(device.faults ? [device.faults] : []),
  ].join('\n');
}
