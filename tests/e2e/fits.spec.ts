/** No text runs out of its box and nothing out of the window, in German, which is longer. */
import { expect, test, type Page } from '@playwright/test';
import { started } from './helpers';

const SIZES = [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 780, height: 360 }, { width: 915, height: 412 }, { width: 832, height: 384 }, { width: 832, height: 320 }];

/** What is wider or higher than its box, or lies outside of the window, or over another thing that can be chosen */
const wrong = (page: Page): Promise<string[]> => page.evaluate(() => {
  const out: string[] = [], seen = Array.from(document.querySelectorAll<HTMLElement>('#signs *')).filter((e) => e.offsetParent && !e.closest('.ring, svg'));
  for (const e of seen) {
    const r = e.getBoundingClientRect(), what = `${e.className || e.tagName} "${(e.textContent ?? '').slice(0, 30)}"`;
    if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push(`outside: ${what}`);
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && e.childNodes.length && getComputedStyle(e).display !== 'inline') out.push(`too wide: ${what} ${e.scrollWidth} > ${e.clientWidth}`);
  }
  // The menus keep away from every edge, and from the notch
  const section = document.querySelector<HTMLElement>('.menu:not([hidden]) > section');
  if (section) {
    const { paddingTop, paddingBottom, paddingLeft, paddingRight } = getComputedStyle(section), px = (s: string): number => Math.max(16, parseFloat(s));
    if (Math.min(...[paddingTop, paddingBottom, paddingLeft, paddingRight].map(parseFloat)) < 16) out.push('too little around the menu');
    for (const e of section.querySelectorAll<HTMLElement>('*')) {
      const r = e.getBoundingClientRect();
      if (r.width && (r.left < px(paddingLeft) - 1 || r.top < px(paddingTop) - 1 || r.right > innerWidth - px(paddingRight) + 1 || r.bottom > innerHeight - px(paddingBottom) + 1)) out.push(`at the edge: ${e.className || e.tagName} "${(e.textContent ?? '').slice(0, 20)}" ${Math.round(r.top)} ${Math.round(innerHeight - r.bottom)}`);
    }
  }
  const go = seen.filter((e) => e.dataset['go'] || e.matches('h1, h2, .ranks, .deeds'));
  for (const [i, a] of go.entries()) for (const b of go.slice(i + 1)) {
    const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) out.push(`over each other: ${a.dataset['go'] ?? a.className} ${b.dataset['go'] ?? b.className}`);
  }
  return out;
});

for (const size of SIZES) {
  test(`everything fits into ${size.width} x ${size.height}`, async ({ browser, baseURL }) => {
    const phone = size.height < 500, context = await browser.newContext({ baseURL: baseURL!, viewport: size, hasTouch: phone, isMobile: phone }), page = await context.newPage();
    await page.goto('/?draw=off&seed=4&language=de');
    await started(page);
    await page.evaluate(() => document.fonts.ready);
    const found: Record<string, string[]> = {}, look = async (name: string): Promise<void> => { const w = await wrong(page); if (w.length) found[name] = w; };
    const flow = (work: string): Promise<void> => page.evaluate((w) => {
      const { flow: f, game } = window.morituri, ways = (f as unknown as { ways: Record<string, () => void> }).ways;
      const todo: Record<string, () => void> = {
        full() { const page_ = f.roster as unknown as { missing(): unknown[] }; page_.missing = () => []; for (const d of ['keys', 'pad-0', 'pad-1', 'pad-2', 'pad-3', 'pad-4', 'pad-5', 'touch']) f.join(d); },
        fight() { f.fight(true); game.step(40); },
        dead() { game.step(130); for (const p of ['p2', 'p5']) f.roster.without(p); (f as unknown as { changed(): void }).changed(); game.step(2); },
        score() { for (let i = 0; i < 3000 && !document.querySelector('.score:not([hidden])'); i++) game.step(5); },
        end() { for (let i = 0; i < 3000 && f.state !== 'end'; i++) game.step(60); },
        pause() { f.fight(true); f.pause(); },
        lost() { (f.roster as unknown as { missing(): unknown[] }).missing = () => f.roster.people().slice(0, 1); f.picture(0); },
        without() { ways['without']!(); },
        phones() {
          (f as unknown as { options: { devices: { kind(): string } } }).options.devices.kind = () => 'phone';
          f.fight(true);
          game.step(190);
          game.world!.fighters.forEach((g, i) => { if (i % 2) g.holds = ['roundShield', 'sword']; });
          game.step(1);
        },
        back() { f.menu.quit(); },
        asks() { (f as unknown as { askLeave(id: string): void }).askLeave('p2'); },
      };
      (todo[w] ?? ways[w]!)();
    }, work);
    await look('empty');
    await flow('full');
    await look('full');
    for (const screen of ['rules', 'settings', 'how', 'home']) { await flow(screen); await look(screen); await flow('back'); }
    for (const kind of ['nintendo', 'xbox', 'keys']) {
      await page.evaluate((k) => { const f = window.morituri.flow as unknown as { kind: string; refresh(): void }; f.kind = k; f.refresh(); }, kind);
      await look(`the first page with ${kind}`);
      await flow('asks');
      await look(`whether to leave, with ${kind}`);
      await flow('back');
    }
    await flow('settings');
    await page.getByRole('button', { name: 'Mitwirkende' }).click();
    await expect(page.getByText('Kevin MacLeod')).toBeVisible();
    await look('credits');
    await flow('back');
    await flow('back');
    for (const kind of ['nintendo', 'keys', 'mouse']) {
      await page.evaluate((k) => { (window.morituri.flow as unknown as { kind: string }).kind = k; }, kind);
      await flow('how');
      await look(`how with ${kind}`);
      await flow('back');
    }
    // What a room online would show, without a server
    for (const screen of ['online', 'code', 'invite', 'room']) {
      await page.evaluate((s) => {
        const f = window.morituri.flow as unknown as { ways: Record<string, () => void>; askCode(): void; kind: string; table: object | null; refresh(): void; above(draw: unknown): void };
        if (s === 'room' || s === 'invite') f.table = { code: 'WMWM', leave() {} };
        if (s === 'code') { f.kind = 'nintendo'; f.askCode(); }
        if (s === 'online' || s === 'invite') f.ways[s]!();
        if (s === 'room') f.refresh();
      }, screen);
      await look(`${screen} page of a room`);
      if (screen !== 'room') await flow('back');
      await page.evaluate(() => { const f = window.morituri.flow as unknown as { table: null; kind: string; refresh(): void }; Object.assign(f, { table: null, kind: 'keys' }); f.refresh(); });
    }
    for (const why of ['moved', 'closed', 'refused']) {
      const put = (line: string | null): Promise<void> => page.evaluate((state) => { const f = window.morituri.flow as unknown as { line: object | null; table: object | null; members: unknown; lookElsewhere(): void }; f.line = state ? { state, client: { members: f.members } } : null; f.table = state ? {} : null; f.lookElsewhere(); }, line);
      await put(why);
      await expect(page.locator('[data-go="here"]')).toBeVisible();
      await look(why);
      await put(null);
    }
    for (const who of ['p1', 'p2']) {
      await page.evaluate((p) => { (window.morituri.flow as unknown as { ways: { person(id: string): void } }).ways.person(p); }, who);
      await look(`the name of ${who === 'p1' ? 'somebody at the keyboard' : 'somebody with a controller'}`);
      await flow('back');
    }
    for (const moment of ['fight', 'dead', 'score', 'end', 'pause', 'lost', 'without', 'phones']) { await flow(moment); await look(moment); }
    expect(found).toEqual({});
    if (phone) {
      const small = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('#signs button, #signs .choice, #signs .finger')).filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5).map((e) => e.className));
      expect(small).toEqual([]);
    }
    await context.close();
  });
}
