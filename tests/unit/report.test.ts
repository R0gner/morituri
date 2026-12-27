import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as report from '../../src/report';

const kept = new Map<string, string>(), heard = new Map<string, () => void>();
/** Another page of the same device */
const page = async (): Promise<typeof report> => { vi.resetModules(); return import('../../src/report'); };
beforeEach(() => {
  kept.clear();
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
  vi.stubGlobal('addEventListener', (name: string, f: () => void) => heard.set(name, f));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('a page that hangs while it draws is found by the next one', async () => {
  const first = await page();
  expect(first.beginReport()).toBeNull();
  first.drawsWith('webgpu');
  first.closely();
  first.doing(null);
  first.doing(null);
  first.doing('picture');
  vi.advanceTimersByTime(20_000);
  const second = await page();
  expect(second.beginReport()).toBe('webgpu');
  expect(second.reported()).toContain('stopped at: picture, webgpu');
  // Once is enough
  expect((await page()).beginReport()).toBeNull();
});

test('a page that hangs in something else says so, but nothing else is drawn with because of it', async () => {
  const first = await page();
  first.beginReport();
  first.drawsWith('webgl');
  first.closely();
  first.doing('no picture: sound');
  vi.advanceTimersByTime(20_000);
  const second = await page();
  expect(second.beginReport()).toBeNull();
  expect(second.reported()).toContain('no picture: sound');
});

test('whoever closes the page, or has seen enough pictures, has not hung', async () => {
  const first = await page();
  first.beginReport();
  first.closely(2);
  for (let i = 0; i < 2; i++) { first.doing('picture'); first.doing(null); }
  expect(kept.has('morituri-at')).toBe(false);
  first.closely();
  first.doing('picture');
  heard.get('pagehide')!();
  expect(kept.has('morituri-at')).toBe(false);
});

test('the same error in every picture is one line, and only the last pages stay', async () => {
  for (let i = 0; i < 5; i++) { const now = await page(); now.beginReport(); for (let n = 0; n < 9; n++) now.note(`page ${i}`); }
  const text = (await page()).beginReport() ?? '';
  expect(text).toBe('');
  const last = await page();
  last.beginReport();
  expect(last.reported().match(/page \d/g)).toEqual(['page 3', 'page 4']);
});

test('a slow device whose page was closed in the middle of a picture is left alone, unless it happens again', async () => {
  const slow = async (): Promise<void> => {
    const now = await page();
    now.beginReport();
    now.drawsWith('webgl');
    now.closely();
    for (let i = 0; i < 3; i++) { vi.advanceTimersByTime(900); now.doing(null); }
    now.doing('picture');
    vi.advanceTimersByTime(20_000);
  };
  await slow();
  const second = await page();
  expect(second.beginReport()).toBeNull();
  await slow();
  expect((await page()).beginReport()).toBe('webgl');
});
