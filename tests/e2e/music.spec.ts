/** Nobody here can hear the music, so it is measured: a whole round of both kinds, and that it starts in the game. Rendered without a clock and with a fixed seed, so it is the same every time. */
import { expect, test } from '@playwright/test';
import type { render, ROUND } from '../../src/music/lab';
import { started } from './helpers';

declare global { interface Window { morituriMusicLab: { render: typeof render; ROUND: typeof ROUND } } }

test.describe.configure({ mode: 'parallel' });

for (const kind of ['own', 'library'] as const) {
  test(`${kind}: loud enough, never too loud, silent for the last kill`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/?draw=off#lab=music');
    await page.waitForFunction(() => window.morituriMusicLab);
    const { peak, loud } = await page.evaluate(async (which) => {
      const { buffer } = await window.morituriMusicLab.render(which, window.morituriMusicLab.ROUND, 52, 22050, 1), data = buffer.getChannelData(0);
      const between = (from: number, to: number): number => {
        let sum = 0;
        for (let i = from * 22050; i < to * 22050; i++) sum += data[Math.floor(i)]! ** 2;
        return 10 * Math.log10(sum / ((to - from) * 22050) + 1e-12);
      };
      return { peak: 20 * Math.log10(data.reduce((m, v) => Math.max(m, Math.abs(v)), 0)), loud: { calm: between(1, 3), fight: between(8, 26), last: between(29, 40), silent: between(40.6, 42.5), victory: between(43, 48) } };
    }, kind);
    expect(peak).toBeLessThanOrEqual(-1);
    expect(loud.calm).toBeLessThan(loud.fight - 3);
    expect(loud.fight).toBeGreaterThan(-27);
    expect(loud.last).toBeGreaterThan(loud.fight + 1);
    expect(loud.silent).toBeLessThan(-60);
    expect(loud.victory).toBeGreaterThan(-26);
    expect(errors).toEqual([]);
  });
}

test('it starts with the first key, and the lab has a button for every state', async ({ page }) => {
  const errors: string[] = [], asked: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (/No music/.test(m.text())) errors.push(m.text()); });
  page.on('request', (r) => { if (r.url().includes('.mp3')) asked.push(r.url()); });
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    Object.assign(window, { played: 0 });
    AudioBufferSourceNode.prototype.start = function (...when) { if (this.context instanceof AudioContext && this.buffer!.duration > 12) (window as unknown as { played: number }).played++; start.apply(this, when); };
  });
  await page.goto('/?draw=off&seed=1#play=bots&arena=sands');
  await started(page);
  expect(await page.evaluate(() => (window as unknown as { played: number }).played)).toBe(0);
  await page.keyboard.press('Space');
  // The drone is the longest of all
  await page.waitForFunction(() => (window as unknown as { played: number }).played > 0);
  expect(asked).toEqual([]);

  await page.goto('/?draw=off#lab=music');
  await expect(page.locator('.lab main button')).toHaveCount(15);
  await page.locator('.lab main button').nth(7).click();
  await expect(page.locator('.lab main p').filter({ hasText: / \d+\.\d s$/ })).toBeVisible();
  expect(errors).toEqual([]);
});
