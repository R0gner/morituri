/** Shaders that take long, or never get done: nobody sits in front of a picture that stands still without a word (#46). */
import { expect, test, type Page } from '@playwright/test';

interface Drawn { view?: { which: string } }
test.use({ viewport: { width: 480, height: 270 } });

/** The browser says of every shader that it is not done, for so many seconds of the page */
const slowShaders = (page: Page, seconds: number): Promise<unknown> => page.addInitScript((until) => {
  const DONE = 0x91b1, gl = WebGL2RenderingContext.prototype, asks = gl.getProgramParameter, has = gl.getExtension as (this: WebGL2RenderingContext, name: string) => unknown;
  // Without a graphics chip there is no such question, and shaders are simply waited for
  gl.getExtension = function (this: WebGL2RenderingContext, name: string) { return name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: DONE } : has.call(this, name); } as never;
  gl.getProgramParameter = function (program, what) { return what === DONE ? performance.now() > until * 1000 : asks.call(this, program, what); };
}, seconds);
const now = (page: Page): Promise<{ step: number; paused: boolean }> => page.evaluate(() => { const { game } = window.morituri; return { step: game.world!.step, paused: game.paused }; });

test('the round waits for the picture and says why, and the text about it can be read from the settings', async ({ page }) => {
  test.setTimeout(120_000);
  await slowShaders(page, 15);
  await page.goto('/?renderer=webgl&language=en#play=keys&arena=sands&seed=3');
  await expect(page.getByText('The picture is still being prepared.')).toBeVisible({ timeout: 14_000 });
  expect(await now(page)).toEqual({ step: 0, paused: true });
  await expect(page.locator('#stage canvas')).toHaveCSS('opacity', '1', { timeout: 60_000 });
  await expect(page.getByText('The picture is still being prepared.')).toBeHidden();
  await expect.poll(async () => (await now(page)).step, { timeout: 40_000 }).toBeGreaterThan(0);

  await page.goto('/?language=en&draw=off');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Speed and faults' }).click();
  await expect(page.locator('.speed pre')).toContainText('shaders, the slowest');
});

test('a page that hung while it drew is followed by one that draws in another way', async ({ page }) => {
  await page.addInitScript(() => { if (!sessionStorage.getItem('once')) { sessionStorage.setItem('once', '1'); localStorage.setItem('morituri-at', JSON.stringify({ at: Date.now() - 20_000, what: 'picture', way: 'webgl', quick: true })); } });
  await page.goto('/?language=en#play=bots&arena=sands');
  await page.waitForFunction(() => (window.morituri as unknown as Drawn)?.view);
  expect(await page.evaluate(() => (window.morituri as unknown as Drawn).view!.which)).toBe('old');
  await page.goto('/?language=en&draw=off#lab=speed');
  await expect(page.locator('.speed pre')).toContainText('The page before this one stopped at: picture, webgl');
});
