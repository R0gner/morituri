import { expect, test } from 'vitest';
import { LANGUAGES } from '../../src/i18n';
import { allRuns, isSoft, isTwice, threeOf, told, type Device, type Measured, type Result } from '../../src/speedtext';

const words = LANGUAGES['en']!.speed;
const device: Device = { faults: '', chip: 'A chip', gpu: '', soft: false, browser: 'A browser', page: '915 x 412, x 3', day: '2026-12-27' };
const good: Measured = { way: 'webgl', which: '', picture: [16.7, 17, 33.4], processor: [4, 5, 6], pictures: 1800, seconds: 30, late: 3, screen: 16.7, chosen: 'high', quality: 'high', field: '915 x 412', away: false, lost: false };
const of = (measured: Measured | null, renderer = '', body: string | null = null): Result => ({ run: { renderer, body }, measured });

test('half, 95 and 99 of 100', () => {
  expect(threeOf(Array.from({ length: 100 }, (_, i) => 100 - i))).toEqual([51, 96, 100]);
  expect(threeOf([])).toEqual([0, 0, 0]);
});

test('what draws without a chip has many names', () => {
  expect(['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', 'llvmpipe (LLVM 19.1.7, 256 bits)', 'Microsoft Basic Render Driver'].map(isSoft)).toEqual([true, true, true]);
  expect(isSoft('ANGLE (AMD, AMD Radeon 680M, OpenGL 4.6)')).toBe(false);
});

test('nothing is measured twice where there is no WebGPU', () => {
  const [first, second, third] = allRuns(['a']);
  expect(allRuns(['a']).map((r) => `${r.renderer}/${r.body}`)).toEqual(['/null', 'webgl/null', 'old/null', '/a']);
  expect(isTwice(second!, [{ run: first!, measured: good }])).toBe(true);
  expect(isTwice(second!, [{ run: first!, measured: { ...good, way: 'webgpu' } }])).toBe(false);
  expect(isTwice(third!, [{ run: first!, measured: good }])).toBe(false);
});

test('the text has everything that is asked for, and a warning only when there is a reason', () => {
  const text = told(device, [of(good), of(null, 'old')], words);
  for (const part of ['16.7 / 17.0 / 33.4', '4.0 / 5.0 / 6.0', 'A chip', 'A browser', '915 x 412, x 3', '60 pictures per second', words.webgl, words.broken]) expect(text).toContain(part);
  expect(text).not.toContain('NOTE');
  expect(text).toContain(`${words.faults}: ${words.noFaults}`);
  // Without a measurement as well, for a device on which no round begins
  const faults = told({ ...device, faults: '2026-12-27T16:00\n  4.1 s: stopped' }, [], words);
  expect(faults).toContain('4.1 s: stopped');
  expect(faults).not.toContain(words.legend);
  expect(told({ ...device, soft: true }, [of(good)], words)).toContain(words.soft);
  expect(told(device, [of({ ...good, picture: [33.3, 40, 50], quality: 'low', lost: true, away: true })], words).match(/NOTE/g)).toHaveLength(4);
});
