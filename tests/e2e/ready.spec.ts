/** The first page, where everybody chooses a colour for themselves and says that they are ready. The rule is in docs/controls.md of Couchgames. */
import { expect, test, type Page } from '@playwright/test';
import { calm, controllers, grown, started } from './helpers';

const YES = 0, LEFT_ONE = 2, UPPER = 3, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const state = (page: Page): Promise<string> => page.evaluate(() => window.morituri.flow.state);
const colors = (page: Page): Promise<string[]> => page.evaluate(() => window.morituri.flow.roster.people().map((p) => p.color));
const settled = (page: Page): Promise<void> => page.evaluate(() => { const f = window.morituri.flow as unknown as { deaf: number; joined: number; fresh: Map<string, number> }; f.deaf = f.joined = 0; f.fresh.clear(); });
/** Where everything on the page is */
const layout = (page: Page): Promise<string> => page.evaluate(() => JSON.stringify(Array.from(document.querySelectorAll('.start h1, .start .place, .start .name, .start .row, .start .big, .start .holds'), (e) => { const { y, height } = e.getBoundingClientRect(); return [e.className, Math.round(y), Math.round(height)]; }), (_, v: unknown) => (typeof v === 'string' ? v.replace(/ ?(ready|arrived|waits|anyway|on)\b/g, '') : v)));

async function table(page: Page, people: number): Promise<Awaited<ReturnType<typeof controllers>>> {
  const pads = await controllers(page);
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  for (let i = 0; i < people; i++) { await pads.plug(i); await pads.press(i, YES); }
  await expect(page.locator('.place:not(.bot):not(.free)')).toHaveCount(people);
  await settled(page);
  await grown(page);
  return pads;
}

test('three at one screen: each has a card, the page says whom it waits for, and the last one just holds on', async ({ page }) => {
  const pads = await table(page, 3), fight = page.locator('[data-go=fight]'), ready = page.locator('.place.ready .name'), before = await colors(page), where = await layout(page);
  await expect(fight).toHaveText('Waiting for 3');
  // Left and right are for the own colour, at the same time, and nobody gets one that somebody has
  await pads.press(1, RIGHT);
  await pads.press(2, LEFT);
  const now = await colors(page);
  expect([now[0], now[1] !== before[1], now[2] !== before[2], new Set(now).size]).toEqual([before[0], true, true, 3]);
  // Only whoever leads gets to what counts for all
  await pads.press(1, UP);
  await expect(page.locator('.menu .on')).toHaveAttribute('data-go', 'fight');
  await pads.press(1, YES);
  await expect(ready).toHaveText(['Verus']);
  await expect(page.locator('.place.ready .sure')).toHaveText('Ready');
  await expect(fight).toHaveText('Waiting for Flamma and Crixus');
  // From here on nothing changes the choice, and nothing on the page has moved
  await pads.press(1, RIGHT);
  expect(await colors(page)).toEqual(now);
  expect(await layout(page)).toBe(where);
  // Whoever does not lead cannot begin without the others
  await pads.hold(1, YES);
  await page.waitForTimeout(900);
  await pads.hold(1, -1);
  expect(await state(page)).toBe('menu');
  // Going back takes it back first, and only then leads out
  await pads.press(1, LEFT_ONE);
  await expect(ready).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Give up your place?' })).toHaveCount(0);
  for (const i of [1, 2]) await pads.press(i, YES);
  await expect(fight).toHaveText('Waiting for Flamma');
  await pads.hold(0, YES);
  await expect(ready).toHaveCount(3);
  await expect.poll(() => state(page)).toBe('fight');
  await pads.hold(0, -1);
  // Back on the page everybody has their colour, and nobody is ready
  await page.evaluate(() => window.morituri.flow.toMenu());
  await expect(ready).toHaveCount(0);
  expect(await colors(page)).toEqual(now);
});

test('whoever leads may go ahead without waiting, and nobody waits for a controller that is gone', async ({ page }) => {
  const pads = await table(page, 3), fight = page.locator('[data-go=fight]'), ready = page.locator('.place.ready .name');
  await pads.press(0, YES);
  await expect(fight).toContainText('Waiting for Verus and Crixus');
  await expect(fight).toContainText('hold to begin without waiting');
  // The menu is theirs as well once they are ready, and takes nobody's ready away
  await pads.press(0, UP);
  await pads.press(0, RIGHT);
  await pads.press(0, DOWN);
  await expect(ready).toHaveText(['Flamma']);
  await pads.press(1, YES);
  await pads.plug(2, false);
  await expect(fight).toContainText('Fight');
  await pads.plug(2);
  await expect(fight).toContainText('Waiting for Crixus');
  // Another name is another choice
  await pads.press(1, UPPER);
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeVisible();
  for (let i = 0; i < 6; i++) await pads.press(1, LEFT_ONE);
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveCount(0);
  await expect(ready).toHaveText(['Flamma']);
  // Somebody who takes it back while the button is held stops it, unless it was held without them anyway
  await pads.hold(0, YES);
  await expect.poll(() => state(page)).toBe('fight');
  await pads.hold(0, -1);
});

test('whoever is alone has not one press more: one that is held, and with the mouse one click', async ({ page }) => {
  const pads = await table(page, 1);
  await expect(page.locator('[data-go=fight]')).toContainText('Fight');
  await pads.press(0, RIGHT);
  await pads.press(0, YES);
  // A tap is no promise, so going back leads out at once
  await expect(page.locator('.place.ready')).toHaveCount(0);
  await pads.hold(0, YES);
  await expect.poll(() => state(page)).toBe('fight');
  await pads.hold(0, -1);
  await page.evaluate(() => window.morituri.flow.toMenu());
  await settled(page);
  await page.waitForTimeout(600);
  await page.locator('[data-go=fight]').click();
  await expect.poll(() => state(page)).toBe('fight');
});

test('with fingers, next to a controller: Ready is the large button, and the own shield takes it back', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true }), page = await context.newPage(), pads = await table(page, 1), fight = page.locator('[data-go=fight]'), ready = page.locator('.place.ready .name');
  await page.evaluate(() => window.morituri.flow.join('touch'));
  await settled(page);
  await calm(page);
  await expect(fight).toHaveText('Ready');
  expect((await fight.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await fight.tap();
  await expect(ready).toHaveText(['Verus']);
  await expect(fight).toHaveText('Waiting for Flamma');
  await fight.tap();
  await page.waitForTimeout(300);
  expect(await state(page)).toBe('menu');
  const before = await colors(page);
  await page.locator('button.shield').nth(1).tap();
  await expect(ready).toHaveCount(0);
  expect(await colors(page)).toEqual(before);
  await page.locator('button.shield').nth(1).tap();
  expect(await colors(page)).not.toEqual(before);
  await fight.tap();
  await pads.press(0, YES);
  await expect(ready).toHaveCount(2);
  await fight.tap();
  await expect.poll(() => state(page)).toBe('fight');
  await context.close();
});
