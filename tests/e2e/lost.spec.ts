/** The graphics device gets lost in the middle of a fight. With the old renderer, because there the next loss leads to a new page at once. */
import { expect, test, type Page } from '@playwright/test';
import { started } from './helpers';

const lose = (page: Page): Promise<void> => page.evaluate(() => { document.querySelector<HTMLCanvasElement>('#stage canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext(); });
const now = (page: Page): Promise<{ step: number; paused: boolean; wins: number | undefined; names: string[] }> => page.evaluate(() => {
  const { game } = window.morituri;
  return { step: game.world!.step, paused: game.paused, wins: game.match!.wins['p1'], names: game.people.map((p) => p.name) };
});

test('the picture comes back, and when it does not the page does, with the same people and points', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 480, height: 270 });
  await page.goto('/?renderer=old&language=en#play=keys&arena=sands&seed=3');
  await started(page);
  const picture = page.locator('#stage canvas'), slow = { timeout: 40_000 };
  await expect(picture).toHaveCSS('opacity', '1', slow);
  await page.evaluate(() => { window.morituri.game.match!.wins['p1'] = 2; });
  const { names } = await now(page);

  // What the signs say, and in which step: a machine without a graphics chip is too slow to look for it from outside
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    setInterval(() => { const text = document.querySelector('.banner.there')?.textContent, now = `${text} ${window.morituri.game.world!.step}`; if (text && seen[seen.length - 1] !== now) seen.push(now); }, 30);
  });
  await lose(page);
  await expect(page.getByText('The picture comes back in a moment')).toBeVisible();
  const lost = await now(page);
  expect(lost.paused).toBe(true);
  await expect(picture).toHaveCSS('opacity', '1', slow);
  await expect.poll(async () => (await now(page)).step, slow).toBeGreaterThan(lost.step);
  // It counted, and nothing moved until then
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  for (const n of [3, 2, 1]) expect(seen).toContain(`${n} ${lost.step}`);

  const loaded = page.waitForEvent('load');
  await lose(page);
  await loaded;
  await started(page);
  expect(await now(page)).toMatchObject({ wins: 2, names });
  await expect.poll(async () => (await now(page)).step, slow).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});
