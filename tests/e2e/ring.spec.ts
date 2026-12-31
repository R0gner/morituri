/** The ring to try finished sounds (#lab=ring), with small made-up ones: GitHub has no others. By controller alone, by keyboard, and by fingers. */
import { expect, test, type Page } from '@playwright/test';
import type { RingStage } from '../../src/ring/stage';
import type { Recordings } from '../../src/sound/files';
import type { Game } from '../../src/game';
import type { Input } from '../../src/sim';
import { packs } from '../unit/sound/made';
import { controllers } from './helpers';

declare global { interface Window { ring: { game: Game; stage: RingStage; recordings: Recordings; hold(input: Input | null): void; step(count: number, input?: Input): void } } }
test.describe.configure({ mode: 'parallel' });

/** What was started, by the name of its buffer */
async function opens(page: Page, files = true, language = 'en'): Promise<string[]> {
  const errors: string[] = [], made = packs();
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const name of ['fight', 'ring'] as const) await page.route(`**/made/${name}`, (route) => route.fulfill({ body: made[name] }));
  await page.addInitScript((there) => {
    if (there) Object.assign(window, { recordedSounds: { fight: '/made/fight', ring: '/made/ring' } });
    const heard: string[] = [], start = AudioBufferSourceNode.prototype.start;
    Object.assign(window, { heard });
    AudioBufferSourceNode.prototype.start = function (...when) { if (this.context instanceof AudioContext) heard.push((this.buffer as AudioBuffer & { of?: string }).of ?? 'other'); start.apply(this, when); };
  }, files);
  await page.goto(`/?draw=off&language=${language}&seed=1#lab=ring`);
  await page.waitForFunction(() => window.ring?.game.world);
  // All of them, and the list drawn with them: it is made anew when a pack is there
  if (files) await page.evaluate(async () => { for (const pack of ['fight', 'ring'] as const) await window.ring.recordings.load(pack); await new Promise((done) => setTimeout(done)); });
  return errors;
}
const heard = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { heard: string[] }).heard.splice(0));
const on = (page: Page): Promise<string> => page.locator('.trial .on').innerText();
/** Walks to the one at this place and strikes once */
const strikes = (page: Page, whom: number): Promise<void> => page.evaluate(async (i) => {
  const nothing = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, strike: false, block: false, throw: false, take: false, roll: false, jump: false };
  const { ring } = window, f = ring.stage.sure.world!.fighters, me = f[0]!, to = f[i]!;
  Object.assign(me, { x: to.x, y: to.y + 1.4 });
  ring.step(20, { ...nothing, lookY: -1 });
  // In real time, or everything would be heard at one moment
  for (let step = 0; step < 40; step++) { ring.step(1, { ...nothing, lookY: -1, strike: step === 0 }); await new Promise((done) => setTimeout(done, 16)); }
}, whom);

test('by controller alone: choose, hear it with the next blow, mark it, and copy the marks', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const pad = await controllers(page), errors = await opens(page);
  const [UP, DOWN, LEFT, RIGHT, MINUS, PLUS] = [12, 13, 14, 15, 8, 9];
  await pad.plug(0);
  await page.keyboard.press('Shift');
  expect(await on(page)).toContain('As today');
  // Drawn, A, B, K, and back around
  await pad.press(0, LEFT);
  expect(await on(page)).toContain('Film trailer with deep bass');
  await expect(page.locator('.trial-says')).toHaveText('Blow: K, Film trailer with deep bass');
  await pad.press(0, MINUS);
  expect(await on(page)).toContain('super');
  await pad.press(0, DOWN); await pad.press(0, RIGHT); await pad.press(0, MINUS); await pad.press(0, MINUS); await pad.press(0, MINUS);
  // Nobody has walked by it
  expect(await page.evaluate(() => window.ring.stage.sure.world!.fighters[0]!.walked)).toBe(0);

  await heard(page);
  await strikes(page, 1);
  let now = await heard(page);
  expect(now.filter((s) => s === 'file:blow')).toHaveLength(2);
  expect(now).not.toContain('hitKill');
  await strikes(page, 3);
  now = await heard(page);
  expect(now.filter((s) => s === 'file:blow')).toHaveLength(1);
  expect(now.filter((s) => s === 'file:metalWood')).toHaveLength(1);

  // Folded away it still says large what plays
  await page.evaluate(() => { window.ring.game.auto = true; });
  await pad.press(0, PLUS);
  await expect(page.locator('.trial .slot')).toHaveCount(0);
  await pad.press(0, UP);
  await expect(page.locator('.trial-says')).toContainText('Blow: K');
  await pad.press(0, PLUS);
  // Below the places: weapon, end, copy, leave
  for (let i = 0; i < 5; i++) await pad.press(0, DOWN);
  await pad.press(0, RIGHT);
  expect(await page.evaluate(() => window.ring.stage.sure.world!.fighters[0]!.holds)).toEqual([null, 'sword']);
  await pad.press(0, DOWN); await pad.press(0, MINUS);
  await page.waitForFunction(() => window.ring.stage.sure.world!.phase === 'over');
  await pad.press(0, DOWN); await pad.press(0, MINUS);
  const text = await page.locator('.trial-told pre').innerText();
  expect(text).toContain('Blow, playing now: K, Film trailer with deep bass');
  expect(text).toContain('super: K, Film trailer with deep bass');
  expect(text).toContain('no: A, Arcade of the nineties');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
  await pad.press(0, MINUS);
  await expect(page.locator('.trial-told')).toBeHidden();
  // It is still there after the page was loaded again
  await page.reload();
  await expect(page.locator('.trial .on')).toContainText('Film trailer');
  await expect(page.locator('.trial .on')).toContainText('super');
  expect(errors).toEqual([]);
});

test('the audience is there from files, and another choice is heard at once', async ({ page }) => {
  const errors = await opens(page), choose = (slot: string, take: string): Promise<void> => page.evaluate(([s, t]) => { Object.assign(window.ring.recordings.chosen, { [s!]: t }); }, [slot, take]);
  await page.keyboard.press('Shift');
  const all: string[] = [], since = async (): Promise<string[]> => { all.push(...await heard(page)); return all; };
  await expect.poll(async () => (await since()).filter((s) => s === 'file:crowdBed').length).toBe(4);
  await choose('crowdBed', ''); await page.waitForTimeout(200); await choose('crowdBed', '1');
  await expect.poll(async () => (await since()).filter((s) => s === 'file:crowdBed').length).toBe(6);
  await choose('killLayer', 'drum1');
  await strikes(page, 1);
  expect(await since()).toEqual(expect.arrayContaining(['file:killCheer', 'file:killLayer']));
  expect(all).not.toContain('file:winCheer');
  await page.evaluate(() => { window.ring.stage.end(); window.ring.step(30); });
  expect(await since()).toContain('file:winCheer');
  expect(errors).toEqual([]);
});

test('without files there is only the drawn sound, arrows choose, and the menu of the lab leads there', async ({ page }) => {
  const errors = await opens(page, false, 'de');
  await page.keyboard.press('ArrowRight');
  expect(await on(page)).toContain('Wie heute, gezeichnet');
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
  expect(await on(page)).toMatch(/Metall auf Holz[^]*super/);
  // The arrows belong to the list, the letters to the feet
  const walked = (): Promise<number> => page.evaluate(() => window.ring.stage.sure.world!.fighters[0]!.walked);
  expect(await walked()).toBe(0);
  await page.keyboard.down('KeyA');
  await expect.poll(walked).toBeGreaterThan(0.5);
  await page.keyboard.up('KeyA');
  await heard(page);
  await strikes(page, 1);
  expect(await heard(page)).toContain('hitKill');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Klang-Ring' }).click({ timeout: 40_000 });
  await expect(page.locator('.trial')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
  test('everything can be hit, and nothing lies under a thumb', async ({ page }) => {
    const errors = await opens(page), wrong = (): Promise<string[]> => page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('.trial button')].filter((e) => e.offsetParent), thumbs = [...document.querySelectorAll('.finger')].map((e) => e.getBoundingClientRect());
      return all.flatMap((e) => {
        const r = e.getBoundingClientRect(), below = thumbs.some((o) => o.left < r.right && o.right > r.left && o.top < r.bottom && o.bottom > r.top), twice = all.some((o) => { const s = o.getBoundingClientRect(); return o !== e && s.left < r.right - 1 && s.right > r.left + 1 && s.top < r.bottom - 1 && s.bottom > r.top + 1; });
        const out = r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight, cut = e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
        return r.width >= 44 && r.height >= 44 && !below && !twice && !out && !cut ? [] : [`${e.textContent} ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}${below ? ' below a thumb' : ''}${twice ? ' below another' : ''}${out ? ' outside' : ''}${cut ? ' cut' : ''}`];
      });
    });
    expect(await wrong()).toEqual([]);
    // One row, or it hides who stands there
    expect((await page.locator('.trial .slots').boundingBox())!.height).toBeLessThan(56);
    await page.getByRole('button', { name: 'Blow: the next one' }).tap();
    await expect(page.locator('.trial-says')).toContainText('Blow: A');
    await page.getByRole('button', { name: 'Blow: Mark' }).tap();
    expect(await wrong()).toEqual([]);
    await page.getByRole('button', { name: 'Blow', exact: true }).tap();
    expect(await on(page)).toContain('Metal on wood');
    await page.getByRole('button', { name: 'Sword and shield' }).tap();
    await expect(page.getByRole('button', { name: 'Sword alone' })).toBeVisible();
    await page.getByRole('button', { name: 'Fold away' }).tap();
    expect(await page.locator('.trial button').count()).toBe(1);
    expect(errors).toEqual([]);
  });
});
