/** On a phone, on its side: as an app from the home screen, in full screen, and with everything inside of the picture. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import { calm, started } from './helpers';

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

test('held upright there is only one thing to do, and the fight waits until the phone lies on its side', async ({ browser, baseURL }) => {
  const side = { width: 915, height: 412 }, upright = { width: 412, height: 915 }, page = await phone(browser, baseURL, upright), sign = page.locator('.upright');
  // The phone turns when the page asks for it, a test has to do that by hand
  await page.addInitScript(() => { ScreenOrientation.prototype.lock = (to: string) => { document.title = `lies ${to}`; return Promise.resolve(); }; });
  await page.goto('/?draw=off&seed=3');
  await started(page);
  await expect(sign).toContainText('Bitte quer halten');
  await expect(page.locator('[data-go=settings]')).toBeAttached();
  expect(await page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && e.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).map((e) => e.dataset['go']))).toEqual(['sideways']);
  await page.locator('[data-go=sideways]').tap();
  await expect(page).toHaveTitle('lies landscape');
  expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.setViewportSize(side);
  await expect(sign).toBeHidden();
  await page.locator('.join').tap();
  await page.evaluate(() => window.morituri.flow.fight(true));
  const waits = (): Promise<boolean> => page.evaluate(() => window.morituri.game.paused);
  expect(await waits()).toBe(false);
  await page.setViewportSize(upright);
  await expect(sign).toBeVisible();
  expect(await waits()).toBe(true);
  await page.setViewportSize(side);
  await expect(sign).toBeHidden();
  // It counts down first
  expect(await waits()).toBe(true);
  await expect.poll(waits).toBe(false);
  expect(await page.evaluate(() => window.morituri.flow.menu.open)).toBe(false);
  await page.context().close();
});

test('a computer with a narrow window is no phone, and an iPhone gets the sentence alone', async ({ browser, baseURL, page }) => {
  await page.setViewportSize({ width: 500, height: 900 });
  await page.goto('/?draw=off&seed=3');
  await started(page);
  await expect(page.locator('.upright')).toBeHidden();
  const iPhone = await phone(browser, baseURL, { width: 390, height: 844 });
  await iPhone.addInitScript(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false }); });
  await iPhone.goto('/?draw=off&seed=3');
  await started(iPhone);
  await expect(iPhone.locator('.upright')).toBeVisible();
  await expect(iPhone.locator('.upright button')).toHaveCount(0);
  await iPhone.context().close();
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

test('bots with one finger: more, fewer, an empty place, and how strong they are', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL), row = page.locator('[data-go=bots]'), grade = page.locator('[data-go=grade]'), bots = page.locator('.place.bot');
  await page.goto('/?draw=off&seed=3');
  await started(page);
  await expect(row).toHaveCount(0);
  await page.locator('.join').tap();
  await expect(row.locator('.value')).toHaveText('3');
  await expect(grade).toHaveText('Leicht');
  await expect(page.getByText('Taste drücken')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ein Bot weniger' }).tap();
  await expect(bots).toHaveCount(2);
  await row.getByRole('button', { name: 'Ein Bot mehr' }).tap();
  await expect(bots).toHaveCount(3);
  await page.locator('.place.free').first().tap();
  await expect(bots).toHaveCount(4);
  for (const word of ['Mittel', 'Schwer', 'Leicht', 'Mittel']) { await grade.tap(); await expect(grade).toHaveText(word); }
  // The page of the rules has the same
  await page.locator('[data-go=rules]').tap();
  await expect(page.locator('[data-go=fill]')).toContainText('Bis 5 Kämpfer');
  await expect(page.locator('.menu [data-go=grade]')).toContainText('Mittel');
  await page.locator('[data-go=done]').tap();
  // One stays, nobody fights alone
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Ein Bot weniger' }).tap();
  await expect(bots).toHaveCount(1);
  await page.evaluate(() => window.morituri.flow.fight(true));
  expect(await page.evaluate(() => window.morituri.game.world!.fighters.length)).toBe(2);
  await page.context().close();
});

test('middle that nobody has chosen becomes easy, and middle that somebody has chosen stays', async ({ page }) => {
  await page.goto('/?draw=off&seed=3');
  const kept = async (o: object): Promise<string> => {
    await page.evaluate((s) => { localStorage.setItem('morituri', s); }, JSON.stringify(o));
    await page.reload();
    await started(page);
    await page.locator('.join').click();
    return page.locator('[data-go=grade]').innerText();
  };
  expect(await kept({ grade: 'middle', music: 3 })).toBe('Easy');
  expect(await kept({ grade: 'hard', music: 3 })).toBe('Hard');
  expect(await kept({ grade: 'middle', version: 2 })).toBe('Medium');
});

test('bots without a mouse: left and right change what is chosen', async ({ page }) => {
  await page.goto('/?draw=off&seed=3&language=de');
  await started(page);
  await page.keyboard.press('Enter');
  const { keyboard } = page, at = page.locator('.menu .on');
  await expect(at).toHaveAttribute('data-go', 'fight');
  await keyboard.press('ArrowUp');
  await expect(at).toHaveAttribute('data-go', 'grade');
  await keyboard.press('ArrowRight');
  await expect(at).toHaveText('Mittel');
  await keyboard.press('ArrowUp');
  await expect(at).toHaveAttribute('data-go', 'bots');
  await keyboard.press('ArrowLeft');
  await expect(page.locator('.place.bot')).toHaveCount(2);
  // Whatever confirms waits for half a second
  await calm(page);
  await keyboard.press('Enter');
  await expect(page.locator('.place.bot')).toHaveCount(3);
  await keyboard.press('ArrowDown');
  await keyboard.press('ArrowDown');
  await expect(at).toHaveAttribute('data-go', 'fight');
});

test('the thumb slides between strike and block, and two buttons are only there when they are of use', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL, { width: 915, height: 412 });
  await page.goto('/?draw=off&measure=on&seed=3');
  await started(page);
  const seen = await page.evaluate(() => {
    const { flow, game } = window.morituri;
    flow.join('touch');
    flow.fight(true);
    while (game.world!.phase !== 'fight') game.step(20);
    const world = game.world!, me = world.fighters[0]!, of = (name: string): HTMLElement => document.querySelector(`.finger.${name}`)!, middle = (name: string) => { const r = of(name).getBoundingClientRect(); return { clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 }; };
    HTMLElement.prototype.setPointerCapture = () => {};
    const finger = (type: string, on: string, at: string): string => {
      of(on).dispatchEvent(new PointerEvent(type, { pointerId: 7, bubbles: true, ...middle(at) }));
      return [...document.querySelectorAll('.finger.down')].map((e) => e.className.split(' ')[1]).join();
    };
    // The whole time it is the button it was put down on that hears of it
    const slides = [finger('pointerdown', 'block', 'block'), finger('pointermove', 'block', 'strike'), finger('pointermove', 'block', 'throw'), finger('pointermove', 'block', 'block'), finger('pointerup', 'block', 'block'), finger('pointermove', 'block', 'strike')];
    const useful = (): string => { flow.picture(0); return ['take', 'jump'].filter((name) => !of(name).classList.contains('off')).join(); };
    for (const f of world.fighters.slice(1)) Object.assign(f, { x: me.x + 8, state: 'free', holds: [null, null] });
    world.things = [];
    me.holds = [null, null];
    const alone = useful();
    Object.assign(world.fighters[1]!, { x: me.x + 1.2 * Math.cos(me.angle), y: me.y + 1.2 * Math.sin(me.angle), state: 'down', time: 0, lasts: 9 });
    const down = useful();
    return { slides, alone, down, small: [...document.querySelectorAll('.finger')].filter((e) => e.getBoundingClientRect().width < 44).length };
  });
  expect(seen).toEqual({ slides: ['block', 'strike', 'strike', 'block', '', ''], alone: '', down: 'jump', small: 0 });
  await page.context().close();
});
