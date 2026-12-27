/** From the page into the fight and back, with a controller alone, with the keyboard alone, and from the lobby. */
import { expect, test } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import { choose, controllers, started, until } from './helpers';

const SHORT = { goal: { kind: 'first', rounds: 2 }, grade: 'hard' };
/** On a Nintendo controller the right button says yes */
const YES = 1, DOWN = 13;

test('with a controller alone: join, a whole match, again, back to the menu', async ({ page }) => {
  await choose(page, SHORT);
  const pads = await controllers(page);
  await page.goto('/?draw=off&seed=2&language=de');
  await started(page);
  const state = (): Promise<string> => page.evaluate(() => window.morituri.flow.state);
  await expect(page.getByText('Drück eine Taste')).toBeVisible();
  await pads.plug(0);
  await pads.press(0, YES);
  await pads.press(1, 0);
  await expect(page.locator('.place:not(.bot):not(.free)')).toHaveCount(2);
  await page.waitForTimeout(500);
  await pads.press(0, YES);
  await expect.poll(state).toBe('fight');
  expect(await page.evaluate(() => window.morituri.game.world!.fighters.length)).toBe(4);
  expect(await until(page, 'end')).toBe(true);
  await expect(page.getByRole('button', { name: 'Nochmal' })).toBeVisible();
  // Whoever is still pressing when it ends does not begin the next one
  await pads.press(1, YES);
  expect(await state()).toBe('end');
  await page.waitForTimeout(900);
  await pads.press(1, YES);
  await expect.poll(state).toBe('fight');
  expect(await page.evaluate(() => window.morituri.game.match!.wins)).toEqual({});

  // The controller of somebody is gone: pause. Without them it goes on.
  await pads.plug(1, false);
  await expect(page.getByText('Verus: Controller weg')).toBeVisible();
  expect(await page.evaluate(() => window.morituri.game.paused)).toBe(true);
  await pads.press(0, YES);
  await expect.poll(() => page.evaluate(() => window.morituri.game.paused)).toBe(false);
  expect(await page.evaluate(() => window.morituri.game.match!.people.includes('p2'))).toBe(false);

  await until(page, 'end');
  await page.waitForTimeout(900);
  await pads.press(0, 15);
  await pads.press(0, YES);
  await expect.poll(state).toBe('menu');
  await pads.press(0, DOWN);
  await expect(page.locator('.on')).toHaveCount(1);
});

test('with the keyboard alone, and a second one at it', async ({ page }) => {
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Second at the keyboard' }).click();
  await expect(page.locator('.place:not(.bot):not(.free)')).toHaveCount(2);
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.morituri.flow.state)).toBe('fight');
  await page.keyboard.press('Escape');
  await expect(page.getByText('Pause')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.morituri.flow.state)).toBe('menu');
});

test('from the lobby: everybody is there, the result, again, and back', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'controller', pad: 0 }, { name: 'Ben', input: 'controller' }, { name: 'Cem', input: 'keyboard' }] });
  try {
    const frame = await lobby.frame(), state = (): Promise<string> => frame.evaluate(() => window.morituri.flow.state);
    await expect(lobby.game().getByText('Ada')).toBeVisible();
    await lobby.press('Ada', 'a');
    await expect.poll(state).toBe('fight');
    lobby.pause();
    await expect.poll(() => frame.evaluate(() => window.morituri.game.paused)).toBe(true);
    lobby.resume();
    await expect.poll(() => frame.evaluate(() => window.morituri.game.paused)).toBe(false);
    expect(await until(frame, 'end')).toBe(true);
    await expect.poll(() => lobby.results.length).toBe(1);
    expect(Object.keys(lobby.results[0]!.points).sort()).toEqual(['Ada', 'Ben', 'Cem'].map((n) => lobby.idOf(n)).sort());
    await lobby.page().waitForTimeout(900);
    await lobby.press('Ben', 'a');
    await expect.poll(state).toBe('fight');
    lobby.check();
  } finally { await lobby.close(); }
});
