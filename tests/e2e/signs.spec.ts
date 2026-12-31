/** The names and signs at the edge never hide where somebody can stand, measured with the real camera. Nothing is drawn: the machines at GitHub have no graphics chip. */
import { expect, test } from '@playwright/test';
import { numbers } from '../../src/sim';
import { started } from './helpers';

/** With a wall below. In the others people walk up to the edge of the window: there the bar goes pale. */
const WALLED = ['pit', 'passage'];
interface Seen { arena: string; high: number; outside: string[]; hides: number; faint: boolean; signs: number }

for (const [width, height] of [[1280, 720], [1920, 1080]] as const) test(`eight people with phones in all arenas, ${width} x ${height}`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await page.addInitScript(() => { localStorage.setItem('morituri', JSON.stringify({ fill: 8 })); });
  await page.goto('/?seed=4&language=de&draw=off&measure=on');
  await started(page);
  await page.evaluate(() => document.fonts.ready);
  const all = await page.evaluate((radius) => {
    const { flow, game, measure: view } = window.morituri as unknown as { flow: import('../../src/flow').Flow; game: import('../../src/game').Game; measure: { spot(x: number, y: number, h: number): { x: number; y: number } } };
    const inside = flow as unknown as { options: { arena: string; devices: { kind(): string } }; page: { has(): boolean; missing(): unknown[] } };
    inside.options.devices.kind = () => 'phone';
    inside.page.has = () => true;
    for (const d of ['keys', 'pad-0', 'pad-1', 'pad-2', 'pad-3', 'pad-4', 'pad-5', 'pad-6']) flow.join(d);
    inside.page.missing = () => [];
    return ['sands', 'gates', 'columns', 'passage', 'pit', 'cross'].map((arena): Seen => {
      inside.options.arena = arena;
      flow.fight(true);
      while (game.world!.phase !== 'fight') game.step(20);
      const world = game.world!, { walls } = world.arena;
      const chips = [...document.querySelectorAll<HTMLElement>('.chip')], box = (e: Element): DOMRect => e.getBoundingClientRect(), outside: string[] = [];
      let signs = 0;
      const inBar = (flow as unknown as { signs: { pupils: Map<string, unknown>; chips: { left: number; next: string[]; kind: string }[] } }).signs;
      const look = (): void => {
        game.step(1);
        for (const chip of chips) {
          const sign = chip.querySelector<HTMLElement>('.sign:not([hidden])'), a = box(chip);
          if (!sign) continue;
          signs++;
          for (const e of [sign, ...sign.querySelectorAll('*')]) { const b = box(e); if (b.width && (b.top < a.top - 1 || b.bottom > a.bottom + 1 || b.left < a.left - 1 || b.right > a.right + 1)) outside.push(`${sign.textContent} ${Math.round(b.width)} x ${Math.round(b.height)}`); }
        }
        for (const c of inBar.chips) c.left = 0;
      };
      // Everything a sign can say, for everybody
      inBar.pupils.clear();
      for (const holds of [[null, null], ['roundShield', 'sword'], ['sword', 'largeShield'], ['greatsword', 'greatsword']] as const) {
        for (const f of world.fighters) { f.holds = [...holds]; f.state = 'free'; }
        look();
        look();
      }
      for (const kind of ['phone', 'pad', 'keys', 'keys-right', 'mouse']) for (const line of ['strike:strike', 'strike:bash', 'block:shield', 'block:block', 'throw:throws', 'take:pick', 'roll:roll', 'jump:jump', 'jump:off', 'move strike:stones', 'look strike:stones', 'move:walk']) {
        inBar.pupils.clear();
        for (const c of inBar.chips) Object.assign(c, { kind, next: [line] });
        look();
      }
      for (const c of inBar.chips) c.kind = 'phone';
      // The lowest place for feet below which nobody comes, for every name
      const top = Math.min(...[...chips, ...document.querySelectorAll('.hands')].map((c) => box(c).top));
      let hides = -Infinity;
      for (let x = radius; x < world.arena.width - radius; x += 0.25) for (let y = world.arena.height - radius; y > world.arena.height / 2; y -= 0.05) {
        if (walls.some((w) => x > w.x - radius && x < w.x + w.width + radius && y > w.y - radius && y < w.y + w.height + radius)) continue;
        for (const [far, up] of [[radius, 0], [radius, 1.8]] as const) hides = Math.max(hides, view.spot(x, y + far, up).y - top);
        break;
      }
      const me = world.fighters[0]!;
      Object.assign(me, { x: world.arena.width / 2, y: world.arena.height - radius });
      game.step(1);
      return { arena, high: Math.max(...chips.map((c) => box(c).height)), outside, hides: Math.round(hides), faint: document.querySelector('.chips')!.classList.contains('faint'), signs };
    });
  }, numbers.RADIUS);
  for (const seen of all) {
    expect(seen.outside, seen.arena).toEqual([]);
    expect(seen.signs, seen.arena).toBeGreaterThan(200);
    // Not higher than before there were signs
    expect(seen.high, seen.arena).toBeLessThan(height * 0.06);
    if (WALLED.includes(seen.arena)) expect(seen.hides, seen.arena).toBeLessThanOrEqual(0);
    expect(seen.faint, seen.arena).toBe(seen.hides > 0);
  }
});

test('playing with fingers: whoever stands below a button is seen through it, wherever the round begins', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true }), page = await context.newPage();
  await page.addInitScript(() => { localStorage.setItem('morituri', JSON.stringify({ fill: 4 })); });
  await page.goto('/?seed=4&draw=off&measure=on&arena=sands');
  await started(page);
  const seen = await page.evaluate(() => {
    const { flow, game, measure: view } = window.morituri as unknown as { flow: import('../../src/flow').Flow; game: import('../../src/game').Game; measure: { spot(x: number, y: number, h: number): { x: number; y: number } } };
    flow.join('touch');
    flow.fight(true);
    game.step(10);
    const world = game.world!, { places, width, height } = world.arena, me = world.fighters[0]!, out: { start: boolean; below: boolean; pale: boolean }[] = [];
    for (const f of world.fighters.slice(1)) f.state = 'dead';
    const all = places.map((p) => ({ ...p, start: true }));
    for (let x = 0.4; x < width; x += 0.5) for (let y = 0.4; y < height; y += 0.5) all.push({ x, y, start: false });
    for (const { start, ...at } of all) {
      Object.assign(me, at);
      flow.picture(0);
      const { x, y } = view.spot(me.x, me.y, 1), body = view.spot(me.x + 0.35, me.y, 1).x - x;
      for (const e of document.querySelectorAll('.finger')) { const r = e.getBoundingClientRect(); out.push({ start, below: Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y) < r.width / 2 + body, pale: e.classList.contains('pale') }); }
    }
    return out;
  });
  expect(seen.some((s) => s.below)).toBe(true);
  expect(seen.filter((s) => s.below && !s.pale)).toEqual([]);
  expect(seen.filter((s) => s.start && s.below)).toEqual([]);
  expect(seen.filter((s) => s.pale).length).toBeLessThan(seen.length / 10);
  await context.close();
});

test('during a fight no word lies on the field, only the names while they are shown, two are left and the tally', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('morituri', JSON.stringify({ fill: 4, goal: { kind: 'first', rounds: 2 }, grade: 'easy' })); });
  await page.goto('/?draw=off&seed=5&arena=sands&language=de');
  await started(page);
  const stray = (): Promise<string[]> => page.evaluate(() => {
    const ownText = (e: Element): boolean => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && !!n.textContent?.trim());
    return [...document.querySelectorAll<HTMLElement>('#signs *')].filter((e) => {
      if (!ownText(e)) return false;
      const r = e.getBoundingClientRect(), style = getComputedStyle(e);
      if (!r.width || !r.height || style.display === 'none' || style.visibility === 'hidden') return false;
      if (e.closest('.menu, .corner, .note, .news, .fps, .upright, .chips')) return false;
      const heads = e.closest<HTMLElement>('.heads'), banner = e.closest<HTMLElement>('.banner'), score = e.closest<HTMLElement>('.score');
      if (heads) return heads.hidden || !e.closest('.tag');
      if (banner) return !banner.classList.contains('there') || banner.textContent !== 'Noch zwei';
      if (score) return score.hidden;
      return true;
    }).map((e) => e.textContent ?? '');
  });
  // A weapon in reach with both hands full, so the sign that used to stand there would be there
  await page.evaluate(() => {
    const { flow, game } = window.morituri;
    flow.join('keys');
    flow.fight(true);
    const world = game.world!;
    while (world.phase !== 'fight') game.step(1);
    game.step(10);
    const me = world.fighters[0]!;
    me.holds = ['roundShield', 'sword'];
    world.things.push({ id: 900, kind: 'sword', mode: 'ground', x: me.x, y: me.y, vx: 0, vy: 0, height: 0, angle: 0, spin: 0, owner: -1, crossed: 0, falls: 0, into: -1, passed: [] });
    game.step(1);
  });
  await expect(page.locator('.heads')).toBeVisible();
  expect(await stray()).toEqual([]);
  // The names go after three seconds of the fight
  await page.evaluate(() => {
    const { game } = window.morituri, world = game.world!;
    for (let n = 0; n < 220; n++) {
      world.things.length = 0;
      for (const f of world.fighters) { f.state = 'free'; f.safe = 9; f.holds = [null, null]; }
      game.step(1);
    }
  });
  await expect(page.locator('.heads')).toBeHidden();
  expect(await stray()).toEqual([]);
  // Two are left: the banner across the top, and nothing else
  await page.evaluate(() => {
    const { game } = window.morituri, world = game.world!;
    world.leaving.push(world.fighters[2]!.person, world.fighters[3]!.person);
    game.step(1);
  });
  await expect(page.locator('.banner')).toHaveText('Noch zwei');
  expect(await stray()).toEqual([]);
  // One is left: the tally after the round
  await page.evaluate(() => {
    const { game } = window.morituri, world = game.world!, score = document.querySelector<HTMLElement>('.score')!;
    world.leaving.push(world.fighters[1]!.person);
    for (let n = 0; n < 500 && score.hidden; n++) game.step(1);
  });
  await expect(page.locator('.score')).toBeVisible();
  expect(await stray()).toEqual([]);
});
