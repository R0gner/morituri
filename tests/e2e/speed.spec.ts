/** #lab=speed on a phone: measures by itself, page after page, and the text can be copied. */
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, permissions: ['clipboard-read', 'clipboard-write'] });

test('it measures, says what it has found, and copies it', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  const errors: string[] = [], out: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (r.url().startsWith('http') && !r.url().startsWith(baseURL!)) out.push(r.url()); });
  await page.goto('/?language=en&renderer=old#lab=speed&seconds=2');
  const small = (): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll('.speed button')].filter((b) => { const { width, height, right } = b.getBoundingClientRect(); return width < 44 || height < 44 || right > innerWidth; }).map((b) => b.textContent ?? ''));
  await expect(page.getByRole('button', { name: 'Measure, half a minute' })).toBeVisible();
  await expect(page.locator('.speed pre')).toContainText('What has gone wrong here');
  expect(await small()).toEqual([]);
  // The keyboard goes the way of a controller
  await expect(page.getByRole('button', { name: 'Measure, half a minute' })).toBeFocused();
  await page.keyboard.press('Enter');
  const text = page.locator('.speed pre');
  await expect(text).toContainText('WebGL 2, older renderer, body as in the game', { timeout: 90_000 });
  await expect(text).toContainText('without the graphics chip');
  expect(await small()).toEqual([]);
  await page.getByRole('button', { name: 'Copy all' }).tap();
  await expect(page.getByRole('status')).toHaveText('Copied');
  if (process.env['SHOT']) await page.screenshot({ path: process.env['SHOT'] });
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await text.textContent());
  expect([errors, out]).toEqual([[], []]);
});
