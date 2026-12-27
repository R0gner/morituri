/** On a phone, on its side: as an app from the home screen, in full screen, and with everything inside of the picture. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import { started } from './helpers';

const phone = async (browser: Browser, baseURL: string | undefined, size = { width: 915, height: 412 }): Promise<Page> => (await browser.newContext({ baseURL: baseURL!, viewport: size, screen: size, hasTouch: true, isMobile: true, locale: 'de-DE' })).newPage();

test('can be put on the home screen as an app: the manifest and all icons are there', async ({ page, request }) => {
  await page.goto('/?draw=off');
  const address = (path: string | null): string => new URL(path!, page.url().split('?')[0]).href;
  const link = address(await page.locator('link[rel=manifest]').getAttribute('href')), file = await request.get(link);
  expect(file.headers()['content-type']).toContain('json');
  const { icons, display, orientation, start_url } = await file.json() as { icons: { src: string; sizes: string }[]; display: string; orientation: string; start_url: string };
  expect([display, orientation, new URL(start_url, link).pathname]).toEqual(['fullscreen', 'landscape', '/']);
  for (const { src, sizes } of [...icons, { src: await page.locator('link[rel=apple-touch-icon]').getAttribute('href'), sizes: '180x180' }]) {
    const icon = address(src);
    expect((await request.get(icon)).headers()['content-type']).toBe('image/png');
    expect(await page.evaluate(async (url) => { const i = new Image(); i.src = url; await i.decode(); return `${i.naturalWidth}x${i.naturalHeight}`; }, icon)).toBe(sizes);
  }
});

test('the fight fills the whole screen by itself, and whoever leaves that stays out until they press the button', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL), full = (): Promise<boolean> => page.evaluate(() => !!document.fullscreenElement), button = page.locator('[data-go=full]');
  await page.goto('/?draw=off&seed=3');
  await started(page);
  await expect(button).toHaveText('Vollbild: Aus');
  await button.tap();
  await expect(button).toHaveText('Vollbild: An');
  expect(await full()).toBe(true);
  await button.tap();
  await expect(button).toHaveText('Vollbild: Aus');
  await page.waitForTimeout(700);
  const begin = async (): Promise<void> => {
    await page.locator('[data-go=fight]').tap();
    await expect.poll(() => page.evaluate(() => window.morituri.flow.state)).toBe('fight');
    await page.waitForTimeout(400);
  };
  await page.locator('.join').tap();
  await page.waitForTimeout(600);
  await begin();
  expect(await full()).toBe(false);
  // As with every new visit
  await page.reload();
  await started(page);
  await page.locator('.join').tap();
  await page.waitForTimeout(600);
  await begin();
  await expect.poll(full).toBe(true);
  await page.context().close();
});

test('an iPhone is told how to do it, and in the lobby there is nothing of it', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL);
  await page.addInitScript(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false }); });
  await page.goto('/?draw=off&seed=3');
  await started(page);
  await page.locator('[data-go=home]').tap();
  await expect(page.getByText('Zum Home-Bildschirm')).toBeVisible();
  await page.locator('[data-go=done]').tap();
  await expect(page.locator('[data-go=home]')).toBeVisible();
  await page.context().close();
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off`, shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }] });
  try {
    await expect(lobby.game().locator('[data-go=settings]')).toBeVisible();
    await expect(lobby.game().locator('[data-go=full], [data-go=home]')).toHaveCount(0);
  } finally { await lobby.close(); }
});

/** As the phone says it: the notch on the left or on the right, and the bar for the gestures */
const INSETS = [{ top: 0, left: 0, right: 0, bottom: 0 }, { top: 0, left: 37, right: 0, bottom: 15 }, { top: 0, left: 0, right: 37, bottom: 15 }];
for (const size of [{ width: 915, height: 412 }, { width: 832, height: 320 }]) {
  test(`points, pause and buttons are inside of what can be seen, ${size.width} x ${size.height}`, async ({ browser, baseURL }) => {
    const page = await phone(browser, baseURL, size), chrome = await page.context().newCDPSession(page);
    await page.goto('/?draw=off&seed=3');
    await started(page);
    for (const insets of INSETS) {
      await chrome.send('Emulation.setSafeAreaInsetsOverride', { insets });
      await page.evaluate(() => {
        const { flow, game } = window.morituri;
        if (!flow.roster.people().length) flow.join('touch');
        flow.fight(true);
        game.step(60);
      });
      const found = await page.evaluate((i) => {
        const all = [...document.querySelectorAll<HTMLElement>('.chip, .chip .shield .icon, .corner button, .finger')].filter((e) => e.offsetParent).map((e) => ({ name: e.className, r: e.getBoundingClientRect() }));
        const outside = all.filter(({ r }) => r.left < i.left + 4 || r.top < i.top + 4 || r.right > innerWidth - i.right - 4 || r.bottom > innerHeight - i.bottom - 4).map((e) => e.name);
        const round = all.filter((e) => e.name.includes('finger') || !e.name), over: string[] = [];
        for (const [n, { name, r }] of round.entries()) for (const b of round.slice(n + 1)) if (Math.hypot(r.x + r.width / 2 - b.r.x - b.r.width / 2, r.y + r.height / 2 - b.r.y - b.r.height / 2) < (r.width + b.r.width) / 2) over.push(`${name} ${b.name}`);
        return { count: all.length, outside, over };
      }, insets);
      expect(found.count).toBeGreaterThan(12);
      expect([found.outside, found.over], JSON.stringify(insets)).toEqual([[], []]);
      await page.evaluate(() => window.morituri.flow.toMenu());
    }
    await page.context().close();
  });
}
