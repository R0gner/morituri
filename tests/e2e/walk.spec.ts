/** The thin line through everything: from a key or a stick to the place in the arena. */
import { expect, test } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import { placeOf, started, steps } from './helpers';

const RISE = 151;

test('alone at the keyboard, without a lobby', async ({ page }) => {
  await page.goto('/?draw=off&arena=sands&seed=1#play=keys');
  await started(page);
  await steps(page, RISE);
  const before = await placeOf(page, 'p1');
  await page.keyboard.down('KeyD');
  await steps(page, 30);
  const after = await placeOf(page, 'p1');
  const { width } = await page.evaluate(() => window.morituri.game.world!.arena);
  // To the right. How far exactly is up to the rules and their unit tests.
  const far = (after.x - before.x + width) % width;
  expect(far).toBeGreaterThan(1.8);
  expect(far).toBeLessThan(3);
  expect(after.y).toBeCloseTo(before.y);
});

test('from the lobby, with a controller, a phone and the keyboard', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&arena=sands&seed=1`, shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'controller', pad: 0 }, { name: 'Cem', input: 'controller' }] });
  try {
    const frame = await lobby.frame(), ids = ['Ben', 'Cem'].map((n) => lobby.idOf(n));
    await started(frame);
    await expect(lobby.game().getByRole('button', { name: 'Andere Spiele' })).toBeVisible();
    // Everybody is there already, the button that says yes begins
    lobby.hold('Ben', { buttons: ['a'] });
    await expect.poll(() => frame.evaluate(() => window.morituri.flow.state)).toBe('fight');
    lobby.hold('Ben', { left: [0, 1] });
    lobby.hold('Cem', { left: [0, 1] });
    // Until the sticks have arrived in the game, by the clock
    await expect.poll(() => frame.evaluate((who) => window.morituri.game.world!.fighters.filter((f) => who.includes(f.person)).map((f) => f.before.moveY), ids)).toEqual([1, 1]);
    await steps(frame, RISE);
    const before = await Promise.all(ids.map((id) => placeOf(frame, id)));
    await steps(frame, 20);
    const after = await Promise.all(ids.map((id) => placeOf(frame, id)));
    const { height } = await frame.evaluate(() => window.morituri.game.world!.arena);
    for (const [i, b] of before.entries()) {
      const far = (after[i]!.y - b.y + height) % height;
      expect(far).toBeGreaterThan(1.1);
      expect(far).toBeLessThan(2);
    }

    // Whoever comes late waits for the next round, whoever leaves is dead at once
    expect(await lobby.join({ name: 'Dora', input: 'controller' })).toBe(true);
    const dora = lobby.idOf('Dora');
    await expect.poll(() => frame.evaluate((id) => window.morituri.game.match!.people.includes(id), dora)).toBe(true);
    expect(await frame.evaluate((id) => window.morituri.game.world!.fighters.some((f) => f.person === id), dora)).toBe(false);
    await expect(lobby.game().locator('.waiting')).toHaveText('Dora: Nächste Runde');
    lobby.leave('Cem');
    await expect.poll(() => frame.evaluate((id) => window.morituri.game.match!.people.includes(id), ids[1]!)).toBe(false);
    await steps(frame, 2);
    expect(await frame.evaluate((id) => window.morituri.game.world!.fighters.find((f) => f.person === id)!.state, ids[1]!)).toBe('dead');
    lobby.check();
  } finally { await lobby.close(); }
});
