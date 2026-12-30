/**
 * Nothing is cut off, covered, outside of the picture, too small or too pale, on any page: docs/surfaces.md of Couchgames. Shown is always
 * the worst there is, see everything.ts. What is found and may stay is in known.ts.
 */
import { expect, test as base, type Frame, type Page } from '@playwright/test';
import { openLobby, type TestLobby } from 'couchgames-sdk/playwright';
import { Surfaces, surfaceText } from 'couchgames-check/playwright';
import { startServer } from '../../server/server';
import { rulesNow } from '../../tools/rules.mjs';
import { ALONE, begin, counter, FIGHT, leave, MENUS, NAMES, news, note, sand, show, sit, type Kind } from './everything';
import { KNOWN, LETTERS, TARGETS, type As } from './known';

const SCREENS = [[1280, 720], [1920, 1080], [3840, 2160]] as const, LYING = [[560, 360], [780, 390]] as const, UPRIGHT = [[360, 560], [390, 780]] as const;
const LANGUAGES = ['de', 'en'] as const;

/** The exceptions of a test, checked at its end */
const test = base.extend<{ surfaces: Surfaces }>({
  surfaces: async ({}, use, info) => {
    const as: As = info.title.includes('phone') ? 'phone' : 'screen';
    const surfaces = new Surfaces(KNOWN.filter((e) => e.on === as).map(({ needed, on: _, ...e }) => ({ ...e, ...(needed && !needed.some((part) => info.title.includes(part)) && { sometimes: true }) })));
    await use(surfaces);
    expect.soft(surfaceText(surfaces.unused())).toBe('');
  },
});

/** Looks at every size that counts for a device. page: also what the lobby lays over the game. With SHOTS=folder every page is kept as a picture. */
const looker = (page: Page, at: Page | Frame, surfaces: Surfaces, as: As, who: string) => async (what: string, sizes: readonly (readonly [number, number])[] = as === 'screen' ? SCREENS : LYING): Promise<void> => {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    // What stands above the heads is put there anew for every size
    await at.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
    if (what === 'names above the heads') await show(at, what);
    if (process.env['SHOTS']) await page.screenshot({ path: `${process.env['SHOTS']}/${`${who} ${what}`.replace(/\W+/g, '-')}-${width}.png` });
    const { findings } = await surfaces.look(page, { as, text: LETTERS[as], target: TARGETS[as], name: `${who}: ${what}, ${width} x ${height}` });
    expect.soft(surfaceText(findings)).toBe('');
  }
};
type Look = ReturnType<typeof looker>;

/** Every sign for these devices, and everything else once */
async function fight(at: Page | Frame, look: Look, kinds: readonly Kind[]): Promise<void> {
  await begin(at);
  await look('a round');
  for (const moment of FIGHT) for (const kind of moment === 'what the buttons do' ? kinds : kinds.slice(0, 1)) {
    await show(at, moment, kind);
    await look(moment === 'what the buttons do' ? `${moment}, ${kind}` : moment);
    await leave(at);
  }
}
async function menus(at: Page | Frame, look: Look, kinds: readonly Kind[]): Promise<void> {
  for (const menu of MENUS) for (const kind of menu === 'how to play' ? kinds : kinds.slice(0, 1)) {
    await show(at, menu, kind);
    await look(menu === 'how to play' ? `${menu}, ${kind}` : menu);
    await leave(at);
  }
}
/** Buttons that the short message lies on. The check lets that pass, because it goes away by itself. */
const belowNews = (page: Page): Promise<string[]> => page.evaluate(() => {
  const n = document.querySelector('.news')!.getBoundingClientRect();
  return Array.from(document.querySelectorAll<HTMLElement>('.menu button')).filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.left < n.right && r.right > n.left && r.top < n.bottom && r.bottom > n.top; }).map((e) => e.textContent ?? '');
});
/** The longest that is ever said while a fight goes on */
const NOTES = { de: 'Immer noch kein Bild, wir versuchen es weiter. Kommt keins, den Browser schließen und wieder öffnen. Der Kampf geht weiter, und du behältst deinen Platz.', en: 'After a fault the browser gives us no picture for a while. It comes back by itself, in about two minutes. The match goes on, and you keep your place.' };

for (const language of LANGUAGES) for (const people of [4, 8]) {
  test(`at one screen of the lobby, ${people} people, ${language}`, async ({ browser, baseURL, surfaces }) => {
    test.setTimeout(240_000);
    const lobby: TestLobby = await openLobby(browser, { game: `${baseURL}/?draw=off&measure&seed=4`, shared: language, language, people: NAMES.slice(0, people).map((name) => ({ name, input: 'controller' })) });
    try {
      const at = await lobby.frame(), look = looker(lobby.page(), at, surfaces, 'screen', `couch ${people} ${language}`);
      await sand(at);
      await counter(at);
      await look('the first page');
      for (const name of NAMES.slice(1, 4)) lobby.choosing(name);
      await expect(at.locator('.place.choosing')).toHaveCount(3);
      await look('some still choose');
      for (const name of NAMES.slice(1, 4)) lobby.choosing(name, false);
      await expect(at.locator('.place.choosing')).toHaveCount(0);
      await menus(at, look, ['phone', 'pad']);
      await fight(at, look, ['phone', 'pad', 'nintendo']);
      await note(at, NOTES[language]);
      await look('a note');
      lobby.check();
    } finally { await lobby.close(); }
  });
}
for (const language of LANGUAGES) for (const as of ['screen', 'phone'] as const) {
  test(`without a lobby, ${as}, ${language}`, async ({ browser, baseURL, surfaces }) => {
    test.setTimeout(240_000);
    const phone = as === 'phone', page = await (await browser.newContext({ baseURL: baseURL!, viewport: { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone })).newPage(), look = looker(page, page, surfaces, as, `alone ${as} ${language}`);
    if (phone) await page.setViewportSize({ width: 780, height: 390 });
    await page.goto(`/?draw=off&measure&seed=4&language=${language}`);
    await sand(page);
    await counter(page);
    await look('the first page, nobody');
    await sit(page, 1, phone);
    await look('the first page, one');
    await sit(page, 8, phone);
    await look('the first page, eight');
    await news(page, true);
    await look('somebody comes');
    expect(await belowNews(page)).toEqual([]);
    await news(page, false);
    await menus(page, look, phone ? ['touch', 'pad'] : ['keys', 'mouse']);
    for (const moment of ALONE) { if (moment === 'the home screen' && !phone) continue; await show(page, moment); await look(moment); await leave(page); }
    await fight(page, look, phone ? ['touch'] : ['keys', 'mouse']);
    await note(page, NOTES[language]);
    await look('a note');
    await note(page, '');
    if (phone) await look('held upright', UPRIGHT);
    await page.context().close();
  });
}
for (const language of LANGUAGES) {
  test(`in the lobby, a phone each, ${language}`, async ({ browser, surfaces }) => {
    test.setTimeout(240_000);
    const server = await startServer({ at: 0, build: 'test', version: rulesNow(), origins: null, page: `dist-test/${process.env['MORITURI_PORT']}` });
    const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/?draw=off&measure`, mode: 'own', shared: language, language, people: NAMES.map((name, i) => (i ? { name, input: 'controller', pad: i - 1, ...(i > 1 && { with: NAMES[1]! }) } : { name, input: 'touch' })) });
    try {
      const who = NAMES[0]!, at = await lobby.frame(who), look = looker(lobby.page(who), at, surfaces, 'phone', `lobby phone ${language}`);
      await lobby.page(who).setViewportSize({ width: 780, height: 390 });
      await sand(at);
      await counter(at);
      await look('the first page');
      await menus(at, look, ['touch']);
      await fight(at, look, ['touch']);
      await note(at, NOTES[language]);
      await look('a note');
      await note(at, '');
      await look('held upright', UPRIGHT);
      lobby.check();
    } finally { await lobby.close(); await server.close(); }
  });
}
