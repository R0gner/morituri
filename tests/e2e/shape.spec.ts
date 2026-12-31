/** When all play at one screen the arena has the shape of the window. If that changes in the middle of a round, the round keeps its arena and the next one has the new shape. */
import { expect, test, type Page } from '@playwright/test';
import { choose, started } from './helpers';

type At = (x: number, y: number, height?: number) => { x: number; y: number };
/** The arena, everybody in it, and where its corners are in the window */
const look = (page: Page) => page.evaluate(() => {
  const { game, measure } = window.morituri as unknown as { game: import('../../src/game').Game; measure: { spot: At } }, { arena, fighters, phase, step } = game.world!;
  const a = measure.spot(0, 0, 1.4), b = measure.spot(arena.width, arena.height, 1.4);
  return { width: arena.width, height: arena.height, round: game.match!.round, phase, step, at: fighters.map(({ x, y }) => [x, y]), corners: [a.x, a.y, b.x, b.y].map(Math.round) };
});
const step = (page: Page, count: number): Promise<void> => page.evaluate((n) => window.morituri.game.step(n), count);

test('a window that changes in the middle of a round moves nobody, and the next round fits it', async ({ page }) => {
  await choose(page, { fill: 4, goal: { kind: 'first', rounds: 9 } });
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto('/?draw=off&measure=on&seed=3&arena=sands');
  await started(page);
  await page.evaluate(() => { const { flow, game } = window.morituri; flow.join('keys'); flow.fight(true); game.step(200); });
  const before = await look(page);
  expect(before.width / before.height).toBeCloseTo(4 / 3, 9);
  // All of the window, up to a pixel
  for (const [i, wanted] of [0, 0, 1024, 768].entries()) expect(Math.abs(before.corners[i]! - wanted)).toBeLessThanOrEqual(1);

  // The clock stands still: whatever is different now came from the window
  await page.setViewportSize({ width: 1680, height: 720 });
  await step(page, 0);
  const after = await look(page), { corners, ...rest } = after, { corners: _, ...were } = before;
  expect(rest).toEqual(were);
  // The same arena in a frame, in the middle and not stretched
  const [left, top, right, bottom] = corners as [number, number, number, number];
  expect((right - left) / (bottom - top)).toBeCloseTo(4 / 3, 1);
  expect(Math.abs(left - (1680 - right))).toBeLessThanOrEqual(2);
  expect([left > 300, top, bottom]).toEqual([true, 0, 720]);

  // It goes on in the same arena for as long as this round takes
  await step(page, 60);
  expect((await look(page)).width).toBe(before.width);
  await page.evaluate(() => { const { game } = window.morituri, { round } = game.match!; for (const f of game.world!.fighters.slice(1)) game.world!.leaving.push(f.person); for (let i = 0; i < 100 && (game.match!.round === round || game.world!.phase === 'over'); i++) game.step(20); });
  const next = await look(page);
  expect(next.round).toBe(1);
  expect(next.width / next.height).toBeCloseTo(1680 / 720, 9);
  for (const [i, wanted] of [0, 0, 1680, 720].entries()) expect(Math.abs(next.corners[i]! - wanted)).toBeLessThanOrEqual(1);
});

test('wider than any arena: the widest there is, in the frame', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 540 });
  await page.goto('/?draw=off&measure=on&seed=3&arena=sands');
  await started(page);
  const { width, height, corners: [left, top, right, bottom] } = await look(page);
  expect(width / height).toBeCloseTo(2.4, 9);
  expect([top, bottom]).toEqual([0, 540]);
  expect(Math.abs(right! - left! - 540 * 2.4)).toBeLessThanOrEqual(2);
});

/** What stays free for the thumb at the right, src/style.css */
const THUMB = 32;
/** As a phone says it: the hole of the camera at the left or at the right end */
const HOLES = [{ top: 0, left: 0, right: 0, bottom: 0 }, { top: 0, left: 37, right: 0, bottom: 0 }, { top: 0, left: 0, right: 37, bottom: 0 }];
for (const size of [{ width: 915, height: 412 }, { width: 832, height: 320 }]) {
  test(`on a phone nobody rises under a thumb or the camera, and no weapon comes there, ${size.width} x ${size.height}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, viewport: size, screen: size, hasTouch: true, isMobile: true }), page = await context.newPage(), chrome = await context.newCDPSession(page);
    for (const insets of HOLES) for (const people of [4, 8]) {
      await choose(page, { fill: people });
      await page.goto('/?draw=off&measure=on&seed=3&arena=sands');
      await chrome.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await started(page);
      const seen = await page.evaluate(() => {
        const { flow, game, measure: { spot } } = window.morituri as unknown as { flow: import('../../src/flow').Flow; game: import('../../src/game').Game; measure: { spot: At } };
        flow.join('touch');
        flow.fight(true);
        game.step(10);
        flow.picture(0);
        const { arena } = game.world!, metre = spot(1, 0).x - spot(0, 0).x, buttons = [...document.querySelectorAll('.finger')].map((e) => { const r = e.getBoundingClientRect(); return { name: e.className, x: r.x + r.width / 2, y: r.y + r.height / 2, half: r.width / 2 }; });
        const under = (all: { x: number; y: number }[], height: number, radius: number): string[] => all.flatMap((p, i) => { const at = spot(p.x, p.y, height); return buttons.filter((b) => Math.hypot(at.x - b.x, at.y - b.y) < b.half + radius * metre).map((b) => `${i} ${b.name}`); });
        return { shape: arena.width / arena.height, left: spot(0, 0, 1.4).x, right: spot(arena.width, 0, 1.4).x, places: under(arena.places, 1, 0.35), hatches: under(arena.boxes, 0, 0.3) };
      });
      const what = JSON.stringify([insets, people]), wide = size.width - insets.left - insets.right - THUMB;
      expect(seen.shape, what).toBeCloseTo(Math.min(2.4, wide / size.height), 6);
      expect(seen.left, what).toBeGreaterThan(insets.left - 1);
      expect(seen.right, what).toBeLessThan(size.width - insets.right + 1);
      // Eight are too many for that, and below the bar of a browser there is no room: whoever rises there is seen through the button
      if (people === 8 || size.height < 360) expect(seen.places.filter((p) => !p.includes('pale')), what).toEqual([]);
      else expect([seen.places, seen.hatches], what).toEqual([[], []]);
    }
    await context.close();
  });
}

test('the fight on a phone waits for the whole screen, and its first arena already fits it', async ({ browser, baseURL }) => {
  const bar = { width: 915, height: 340 }, whole = { width: 915, height: 412 };
  const context = await browser.newContext({ baseURL: baseURL!, viewport: bar, screen: whole, hasTouch: true, isMobile: true }), page = await context.newPage();
  await page.goto('/?draw=off&measure=on&seed=3&arena=sands');
  await started(page);
  await page.locator('.join').tap();
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    // The bar of the browser leaves a moment after the page has been told
    document.documentElement.requestFullscreen = () => { document.title = 'asked'; return Promise.resolve(); };
  });
  await page.locator('[data-go=fight]').tap();
  await expect(page).toHaveTitle('asked');
  expect(await page.evaluate(() => window.morituri.flow.state)).toBe('menu');
  await page.setViewportSize(whole);
  await expect.poll(() => page.evaluate(() => window.morituri.flow.state)).toBe('fight');
  const { width, height } = await look(page);
  expect(width / height).toBeCloseTo((915 - THUMB) / 412, 6);
  await context.close();
});
