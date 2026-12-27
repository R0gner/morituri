/** The graphics device gets lost in the middle of a fight. With the old renderer, because there the browser refuses the next one at once. */
import { expect, test, type Frame, type Page } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import { startServer } from '../../server/server';
import type { Line } from '../../src/line';
import { rulesNow } from '../../tools/rules.mjs';
import { started } from './helpers';

interface Said { text: string; step: number; paused: boolean }
const lose = (page: Page | Frame): Promise<void> => page.evaluate(() => { document.querySelector<HTMLCanvasElement>('#stage canvas')!.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext(); });
/** What Chrome does after the second loss within two minutes: no 3D picture of this address, whatever the page does */
const refuse = (page: Page | Frame, seconds: number): Promise<void> => page.evaluate((time) => {
  const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...a: unknown[]) => unknown, until = performance.now() + time * 1000, there = navigator.gpu as GPU | undefined, old = document.querySelector('#stage canvas');
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) { return performance.now() < until && a[0] !== '2d' && this !== old ? null : real.apply(this, a); } as never;
  if (there) there.requestAdapter = () => Promise.resolve(null);
}, seconds);
const now = (page: Page): Promise<{ step: number; paused: boolean; wins: number | undefined; names: string[] }> => page.evaluate(() => {
  const { game } = window.morituri;
  return { step: game.world!.step, paused: game.paused, wins: game.match!.wins['p1'], names: game.people.map((p) => p.name) };
});

test('the picture comes back, also when the browser refuses it for a while, and the fight has waited', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 480, height: 270 });
  await page.goto('/?renderer=old&language=en#play=keys&arena=sands&seed=3');
  await started(page);
  const picture = page.locator('#stage canvas'), slow = { timeout: 40_000 };
  await expect(picture).toHaveCSS('opacity', '1', slow);
  await page.evaluate(() => { window.morituri.game.match!.wins['p1'] = 2; });
  const { names } = await now(page);

  // What the signs say, and in which step: a machine without a graphics chip is too slow to look for it from outside
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    setInterval(() => { const text = document.querySelector('.banner.there')?.textContent, now = `${text} ${window.morituri.game.world!.step}`; if (text && seen[seen.length - 1] !== now) seen.push(now); }, 30);
  });
  // Every word below the picture and how the fight was then: the picture may be back before anybody has looked from outside
  await page.evaluate(() => {
    const said: Said[] = [], note = document.querySelector('.note')!;
    Object.assign(window, { said });
    new MutationObserver(() => { const { game } = window.morituri; said.push({ text: note.textContent!, step: game.world!.step, paused: game.paused }); }).observe(note, { childList: true });
  });
  const said = (): Promise<Said[]> => page.evaluate(() => (window as unknown as { said: Said[] }).said);
  await lose(page);
  const isLost = ({ text }: Said): boolean => text === 'The picture comes back in a moment';
  await expect.poll(async () => (await said()).some(isLost)).toBe(true);
  const lost = (await said()).find(isLost)!;
  expect(lost.paused).toBe(true);
  await expect(picture).toHaveCSS('opacity', '1', slow);
  await expect.poll(async () => (await now(page)).step, slow).toBeGreaterThan(lost.step);
  // The first time it comes back at once, nobody is told to wait for two minutes
  expect((await said()).filter(({ text }) => text.includes('two minutes'))).toEqual([]);
  // It counted, and nothing moved until then
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  for (const n of [3, 2, 1]) expect(seen).toContain(`${n} ${lost.step}`);

  await refuse(page, 13);
  await lose(page);
  await expect(page.getByText('It comes back by itself, in about two minutes. The fight waits.')).toBeVisible();
  const again = await now(page);
  expect(again.paused).toBe(true);
  await expect(picture).toHaveCSS('opacity', '1', { timeout: 60_000 });
  await expect(page.locator('.note')).toBeHidden({ timeout: 40_000 });
  await expect.poll(async () => (await now(page)).step, slow).toBeGreaterThan(again.step);
  expect(await now(page)).toMatchObject({ wins: 2, names });
  expect(errors).toEqual([]);
});

test('in the lobby, everybody at their own device: the match goes on, the place stays, and the device draws with the older renderer from then on', async ({ browser }) => {
  test.setTimeout(120_000);
  const server = await startServer({ at: 0, build: 'test', version: rulesNow(), origins: null, page: `dist-test/${process.env['MORITURI_PORT']}` });
  const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/`, mode: 'own', shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }] });
  try {
    const page = lobby.page('Ada'), ada = await lobby.frame('Ada'), note = lobby.game('Ada').locator('.note');
    await page.setViewportSize({ width: 480, height: 270 });
    await started(ada);
    await page.keyboard.down('Enter');
    // Without a graphics chip the first pictures take seconds each, and the page answers nothing meanwhile
    await expect.poll(() => ada.evaluate(() => window.morituri.flow.state), { timeout: 60_000 }).toBe('fight');
    await page.keyboard.up('Enter');
    const online = (): Promise<{ tick: number; people: string[]; which: string }> => ada.evaluate(() => {
      const { line, view } = window.morituri as unknown as { line: Line; view: { which: string } }, { world, tick } = line.client.sure;
      return { tick, people: world?.fighters.map((f) => f.person) ?? [], which: view.which };
    });
    await expect.poll(() => ada.evaluate(() => getComputedStyle(document.querySelector('#stage canvas')!).opacity), { timeout: 60_000 }).toBe('1');
    await refuse(ada, 8);
    await lose(ada);
    await expect(note).toContainText('Der Kampf geht weiter, und du behältst deinen Platz.');
    // All of it is seen, also on a small screen
    expect(await note.evaluate((e) => { const { left, right } = e.getBoundingClientRect(); return left >= 0 && right <= innerWidth && e.scrollWidth <= e.clientWidth; })).toBe(true);
    const { tick } = await online();
    await expect(note).toBeHidden({ timeout: 60_000 });
    const after = await online();
    expect(after.tick).toBeGreaterThan(tick + 60);
    expect(after.people).toContain(lobby.idOf('Ada'));
    expect(after.which).toBe('old');

    await lobby.reload('Ada');
    const next = await lobby.frame('Ada');
    await started(next);
    expect(await next.evaluate(() => (window.morituri as unknown as { view: { which: string } }).view.which)).toBe('old');
    expect(await next.evaluate(() => (window.morituri as unknown as { line: Line }).line.client.sure.world?.fighters.map((f) => f.person) ?? [])).toContain(lobby.idOf('Ada'));
  } finally { await lobby.close(); await server.close(); }
});
