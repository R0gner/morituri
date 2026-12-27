/** At one screen, without a lobby: whoever presses a button plays, whichever menu is open, and everybody has a name of their own. */
import { expect, test, type Page } from '@playwright/test';
import { controllers, started, until } from './helpers';

const UP = 12, DOWN = 13, LEFT = 14, LETTER_X = 2, START = 9, YES = 1, NO = 0;
const people = (page: Page): Promise<string[]> => page.evaluate(() => window.morituri.flow.roster.people().map((p) => p.name));
/** Presses count at once */
const ready = (page: Page): Promise<void> => page.evaluate(() => {
  const flow = window.morituri.flow as unknown as { deaf: number; joined: number; options: { devices: { rested(): void } } };
  flow.deaf = flow.joined = 0;
  flow.options.devices.rested();
});

test('a button on any controller joins, on every page of the menu, in the fight, in the pause and at the end', async ({ page }) => {
  const pads = await controllers(page);
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  await expect(page.locator('.joins')).toContainText('any button');
  await pads.press(0, YES);
  expect(await people(page)).toHaveLength(1);
  await expect(page.locator('.place:not(.bot) .holds')).toHaveText('Controller');
  let next = 1;
  const joins = async (): Promise<void> => {
    await pads.press(next++, YES);
    expect(await people(page)).toHaveLength(next);
    await expect(page.locator('.news')).toContainText('plays');
  };
  // Where the match is put together, which is where it was not possible
  await page.getByRole('button', { name: 'Rules' }).click();
  await joins();
  await expect(page.getByRole('heading', { name: 'Rules' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.place:not(.bot) .holds')).toHaveText(['Controller 1', 'Controller 2']);
  await page.evaluate(() => window.morituri.flow.fight(true));
  await joins();
  expect(await page.evaluate(() => window.morituri.game.match!.people)).toContain('p3');
  await page.evaluate(() => window.morituri.flow.pause());
  await joins();
});

test('at the end, and away again with the other button', async ({ page }) => {
  const pads = await controllers(page);
  await page.addInitScript(() => { localStorage.setItem('morituri', JSON.stringify({ goal: { kind: 'first', rounds: 1 } })); });
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  await pads.press(0, YES);
  await page.evaluate(() => window.morituri.flow.fight(true));
  expect(await until(page, 'end')).toBe(true);
  await pads.press(1, YES);
  expect(await people(page)).toHaveLength(2);
  await ready(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await ready(page);
  await pads.press(1, NO);
  expect(await people(page)).toHaveLength(1);
  await expect(page.locator('.news')).toContainText('has left');
});

test('a name with a controller alone, the letters on the screen, kept for the next time', async ({ page }) => {
  const pads = await controllers(page);
  await page.goto('/?draw=off&seed=2&language=de');
  await started(page);
  await pads.press(0, YES);
  await pads.press(1, YES);
  await ready(page);
  await pads.press(0, LETTER_X);
  const field = page.getByRole('textbox', { name: 'Name' });
  await expect(field).toHaveValue('Flamma');
  for (let i = 0; i < 6; i++) await pads.press(0, LETTER_X);
  await expect(field).toHaveValue('');
  // The others leave it alone
  await pads.press(1, YES);
  await expect(field).toHaveValue('');
  await pads.press(0, YES);
  await pads.press(0, DOWN);
  await pads.press(0, YES);
  await pads.press(0, UP);
  await pads.press(0, YES);
  await expect(field).toHaveValue('Aka');
  await pads.press(0, START);
  await expect(field).toHaveCount(0);
  expect((await people(page))[0]).toBe('Aka');
  await page.reload();
  await started(page);
  await page.evaluate(() => { (window.morituri.flow.roster as unknown as { has(): boolean }).has = () => true; });
  await pads.press(0, YES);
  expect((await people(page))[0]).toBe('Aka');
  await pads.press(0, LEFT);
});

test('keyboard and mouse: a name with letters that work the menu elsewhere, two at one keyboard, and out again', async ({ page }) => {
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  await page.keyboard.press('Space');
  await expect(page.locator('.place:not(.bot) .holds')).toHaveText('Keyboard');
  await ready(page);
  await page.keyboard.press('n');
  const field = page.getByRole('textbox', { name: 'Name' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Wanda <b>p');
  await expect(field).toHaveValue('Wanda <b>p');
  await page.keyboard.press('Enter');
  await expect(page.locator('.place .name').first()).toHaveText('Wanda <b>p');
  // Nothing of it is a change of mind
  await page.getByRole('button', { name: 'Wanda' }).click();
  await field.fill('Else');
  await page.keyboard.press('Escape');
  expect(await people(page)).toEqual(['Wanda <b>p']);
  await page.getByRole('button', { name: 'Second at the keyboard' }).click();
  await expect(page.locator('.place:not(.bot) .holds')).toHaveText(['Keys, left', 'Keys, right']);
  await page.locator('.place .name').nth(1).click();
  await page.getByRole('button', { name: 'Leave' }).click();
  expect(await people(page)).toEqual(['Wanda <b>p']);
});

test('with fingers alone: a name on a phone', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true }), page = await context.newPage();
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  await page.getByRole('button', { name: 'Tap here' }).tap();
  await ready(page);
  await page.locator('button.name').tap();
  const field = page.getByRole('textbox', { name: 'Name' });
  await field.tap();
  await expect(field).toBeFocused();
  await field.fill('Mia');
  await page.getByRole('button', { name: 'Done' }).tap();
  expect(await people(page)).toEqual(['Mia']);
  await context.close();
});
