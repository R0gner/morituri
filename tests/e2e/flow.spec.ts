/** From the page into the fight and back, with a controller alone, with the keyboard alone, and from the lobby. */
import { expect, test, type Frame, type Page } from '@playwright/test';
import { openLobby, type Button } from 'couchgames-sdk/playwright';
import type { Input } from '../../src/sim';
import { calm, choose, controllers, started, steps, until } from './helpers';

const SHORT = { goal: { kind: 'first', rounds: 2 }, grade: 'hard' };
/** The lower button says yes, on a Nintendo controller as well */
const YES = 0, DOWN = 13;
type Inside = { deaf: number; joined: number; menu: { open: boolean; pass(seconds: number): void }; options: { devices: { rested(): void; read(device: string): Input; kind(device: string): string } } };
/** Seconds in which presses do not count, without waiting for the clock of a slow machine. 0: at once, from every device. */
const deaf = (page: Page | Frame, seconds: number): Promise<void> => page.evaluate((s) => {
  const flow = window.morituri.flow as unknown as Inside;
  flow.deaf = s;
  flow.joined = 0;
  if (!s) flow.menu.pass(9);
  if (!s) flow.options.devices.rested();
}, seconds);
/** Pictures by hand, so many seconds long, while these controllers press this button six times a second, or hold it. What the menu was in between. */
const mash = (page: Page, who: readonly number[], seconds: number, button: number, meanwhile?: { pad: number; there: boolean; at: number } | null, holds = false): Promise<{ open: number; states: string[]; texts: string }> =>
  page.evaluate(([list, long, b, change, on]) => {
    const { flow } = window.morituri, { pads } = window as unknown as { pads: (object | null)[] }, before = pads.slice();
    const pad = (index: number, on: boolean): object => ({ index, id: 'Xbox', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, n) => ({ pressed: on && n === b, value: Number(on && n === b) })) });
    const states = new Set<string>();
    let open = 0;
    for (let i = 0; i < long * 60; i++) {
      if (change && i === Math.round(change.at * 60)) before[change.pad] = pads[change.pad] = change.there ? pad(change.pad, false) : null;
      for (const p of list) if (before[p]) pads[p] = pad(p, on || i % 10 < 5);
      flow.picture(1 / 60);
      states.add(flow.state);
      if (flow.menu.open) open++;
    }
    for (const p of list) if (before[p]) pads[p] = pad(p, false);
    return { open: open / 60, states: [...states], texts: document.querySelector<HTMLElement>('.menu')!.innerText };
  }, [who, seconds, button, meanwhile ?? null, holds] as const);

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
  // Everybody is ready first. A tap does not begin it, and whoever is new has to wait a moment.
  await deaf(page, 0);
  await pads.press(0, YES);
  await pads.press(1, YES);
  await pads.press(0, YES);
  expect(await state()).toBe('menu');
  await pads.hold(0, YES);
  await expect.poll(state).toBe('fight');
  await pads.hold(0, -1);
  expect(await page.evaluate(() => window.morituri.game.world!.fighters.length)).toBe(4);
  expect(await until(page, 'end')).toBe(true);
  await expect(page.getByRole('button', { name: 'Nochmal' })).toBeVisible();
  // Whoever is still pressing when it ends does not begin the next one
  await deaf(page, 99);
  await pads.press(1, YES);
  expect(await state()).toBe('end');
  await deaf(page, 0);
  // Nobody is choosing anything any more, so a tap is enough. The right button of a Nintendo controller says yes too.
  await pads.press(1, 1);
  await expect.poll(state).toBe('fight');
  expect(await page.evaluate(() => window.morituri.game.match!.wins)).toEqual({});

  // From here on by hand: on a slow machine the match would be over before the next question
  await steps(page, 1);
  // The controller of somebody is gone: pause. Without them it goes on.
  await pads.plug(1, false);
  await expect(page.getByText('Verus: Controller weg')).toBeVisible();
  expect(await page.evaluate(() => window.morituri.game.paused)).toBe(true);
  await deaf(page, 0);
  await page.getByRole('button', { name: 'Weiter ohne Verus' }).click();
  await page.getByRole('button', { name: 'Weiter ohne Verus' }).click();
  await expect.poll(() => page.evaluate(() => window.morituri.game.paused)).toBe(false);
  expect(await page.evaluate(() => window.morituri.game.match!.people.includes('p2'))).toBe(false);

  await until(page, 'end');
  await deaf(page, 0);
  await pads.press(0, 15);
  await pads.press(0, YES);
  await expect.poll(state).toBe('menu');
  await pads.press(0, DOWN);
  await expect(page.locator('.on')).toHaveCount(1);
});

test('signs: what the hands do, one after the other, names on a button, and a newcomer in a colour nobody has', async ({ page }) => {
  const pads = await controllers(page);
  await page.goto('/?draw=off&measure=on&seed=5&arena=sands&language=de');
  await started(page);
  for (const i of [0, 1]) { await pads.plug(i); await pads.press(i, YES); }
  await page.evaluate(() => { window.morituri.flow.fight(true); window.morituri.game.step(160); });
  const signs = page.locator('.sign:visible'), waiting = page.locator('.why');
  await expect(signs).toHaveCount(2);
  await expect(signs.first()).toHaveText('schlagen');
  // A sword at the feet: the bar tells once that a tap picks it up, not the field. Then a shield in the other hand.
  await page.evaluate(() => {
    const { game } = window.morituri, world = game.world!, me = world.fighters.find((f) => f.person === 'p1')!;
    world.things.push({ id: 900, kind: 'sword', mode: 'ground', x: me.x, y: me.y, vx: 0, vy: 0, height: 0, angle: 0, spin: 0, owner: -1, crossed: 0, falls: 0, into: -1, passed: [] });
    game.step(1);
  });
  await expect(signs.first()).toHaveText('schlagen');
  await page.evaluate(() => { const { game } = window.morituri; game.world!.fighters.find((f) => f.person === 'p1')!.holds = ['roundShield', 'sword']; game.step(1); });
  await expect(page.locator('.chip.mine').first().locator('.hands .icon:not(.none)')).toHaveCount(2);
  const told = (person: string, want: string): Promise<boolean> => page.evaluate(([who, text]) => {
    const { game } = window.morituri, world = game.world!;
    const sign = (): HTMLElement | null | undefined => {
      const at = world.fighters.findIndex((f) => f.person === who);
      return document.querySelectorAll<HTMLElement>('.chip')[at]?.querySelector<HTMLElement>('.sign:not([hidden])');
    };
    for (let n = 0; n < 400; n++) {
      if (sign()?.textContent === text) return true;
      world.things.length = 0;
      for (const f of world.fighters) { f.state = 'free'; f.safe = 9; if (f.person !== who) f.holds = [null, null]; }
      game.step(1);
    }
    return false;
  }, [person, want] as const);
  // For a moment only, then the next one: first the tap, then the shield, then the name again.
  expect(await told('p1', 'aufheben')).toBe(true);
  expect(await told('p1', 'Schild halten')).toBe(true);
  await expect(page.locator('.chip.told .name').first()).toBeHidden();

  await pads.plug(2);
  await pads.press(2, YES);
  await expect(waiting).toHaveText('CrixusNächste Runde');
  // Not in the place of anybody else
  await expect(waiting).toBeVisible();
  const colors = await page.evaluate(() => { const { flow, game } = window.morituri; return [flow.roster.people()[2]!.color, ...game.inRound.map((p) => p.color)]; });
  expect(new Set(colors).size).toBe(5);

  // Names at the beginning, then only for whoever asks
  await page.evaluate(() => { const { game } = window.morituri; game.world!.time = 1; game.step(1); });
  const names = page.locator('.heads');
  await expect(names).toBeVisible();
  // Nobody dies while we look at signs: nobody has anything to strike with, whatever the bots are up to
  await page.evaluate(() => { const { game } = window.morituri; game.world!.time = 20; for (let i = 0; i < 800; i++) { game.world!.things.length = 0; for (const f of game.world!.fighters) { f.state = 'free'; f.holds = [null, null]; f.spared = 9; } game.step(1); } });
  await expect(names).toBeHidden();
  await expect(waiting).toBeVisible();
  await pads.hold(0, 3);
  await expect(names).toBeVisible();
  await pads.hold(0, -1);
  await expect(names).toBeHidden();
});

test.describe('while everybody rolls all the time', () => {
  const ROLL = 0, PAUSE = 9;
  test.beforeEach(async ({ page }) => {
    await choose(page, SHORT);
    const pads = await controllers(page);
    await page.goto('/?draw=off&seed=5&language=de');
    await started(page);
    for (const i of [0, 1, 2]) { await pads.plug(i); await pads.press(i, YES); }
    await expect(page.locator('.place:not(.bot):not(.free)')).toHaveCount(3);
    // Nothing goes on between the questions
    await page.evaluate(() => {
      const { flow } = window.morituri, picture = flow.picture.bind(flow);
      Object.assign(flow, { picture: (seconds: number) => { if (seconds === 1 / 60) picture(seconds); } });
      flow.fight(true);
    });
    await mash(page, [], 3, ROLL);
  });
  const paused = (page: Page): Promise<boolean> => page.evaluate(() => window.morituri.game.paused);
  const lives = (page: Page, person: string): Promise<boolean> => page.evaluate((p) => window.morituri.game.match!.people.includes(p) && window.morituri.game.world!.fighters.find((f) => f.person === p)!.state !== 'dead', person);

  test('the pause for a lost controller stays, and closes when it is back', async ({ page }) => {
    const lost = await mash(page, [0, 2], 6, ROLL, { pad: 1, there: false, at: 0.1 });
    expect(lost.open).toBeGreaterThan(5.8);
    expect(lost.texts).toContain('Verus: Controller weg');
    expect(await lives(page, 'p2')).toBe(true);
    // Three seconds to find oneself again, then it goes on
    const back = await mash(page, [0, 2], 2.5, ROLL, { pad: 1, there: true, at: 0 });
    expect(back.open).toBeLessThan(0.1);
    expect(await paused(page)).toBe(true);
    await expect(page.locator('.banner')).toHaveText('1');
    await mash(page, [0, 2], 1, ROLL);
    expect(await paused(page)).toBe(false);
    expect(await lives(page, 'p2')).toBe(true);
  });
  test('to go on without somebody is asked twice', async ({ page }) => {
    await mash(page, [], 1, ROLL, { pad: 1, there: false, at: 0 });
    await expect(page.locator('.on')).toHaveAttribute('data-go', 'how');
    await page.getByRole('button', { name: 'Weiter ohne Verus' }).click();
    await expect(page.locator('.on')).toHaveAttribute('data-go', 'wait');
    expect(await lives(page, 'p2')).toBe(true);
    await page.getByRole('button', { name: 'Weiter ohne Verus' }).click();
    await mash(page, [], 3.2, ROLL);
    expect(await paused(page)).toBe(false);
    expect(await lives(page, 'p2')).toBe(false);
  });
  test('the pause somebody wanted stays, and closes for a new press', async ({ page }) => {
    await mash(page, [1], 0.1, PAUSE);
    expect((await mash(page, [0, 2], 5, ROLL)).open).toBe(5);
    // Whoever has let go for a moment may choose
    await mash(page, [], 0.6, ROLL);
    expect((await mash(page, [0], 0.1, ROLL)).open).toBeLessThan(0.1);
    expect(await paused(page)).toBe(false);
  });
  test('whoever rolls in the picture in which somebody else pauses does not close the pause', async ({ page }) => {
    const menus = await page.evaluate(([roll, pause]) => {
      const { flow } = window.morituri, { pads } = window as unknown as { pads: { buttons: object[] }[] };
      pads[0]!.buttons[pause] = pads[1]!.buttons[roll] = pads[2]!.buttons[roll] = { pressed: true, value: 1 };
      return [1, 2, 3].map(() => { flow.picture(1 / 60); return flow.menu.open; });
    }, [ROLL, PAUSE] as const);
    expect(menus).toEqual([true, true, true]);
  });
  test('a button that is still held from the fight chooses nothing', async ({ page }) => {
    await page.evaluate(() => {
      const { pads } = window as unknown as { pads: { buttons: object[] }[] };
      pads[0]!.buttons[0] = { pressed: true, value: 1 };
      const { flow } = window.morituri;
      flow.picture(1 / 60);
      flow.pause('pad-0');
    });
    expect((await mash(page, [], 3, ROLL)).open).toBe(3);
  });
  test('the end is seen, whatever is pressed', async ({ page }) => {
    expect(await until(page, 'end')).toBe(true);
    const seen = await mash(page, [0, 1, 2], 8, ROLL);
    expect(seen.states).toEqual(['end']);
    // Whoever has let go for a moment begins the next one with one press
    await mash(page, [], 0.6, ROLL);
    expect((await mash(page, [0], 0.1, ROLL)).states).toContain('fight');
  });
  test('for 0.8 seconds nobody chooses anything at the end, however calm they are', async ({ page }) => {
    expect(await until(page, 'end')).toBe(true);
    // The plates fill up meanwhile
    const full = (): Promise<number> => page.evaluate(() => { const e = document.querySelector('.menu.deaf [data-go=again]'); return e ? new DOMMatrix(getComputedStyle(e, '::after').transform).a : -1; });
    const plate = (): Promise<string> => page.evaluate(() => { const e = document.querySelector<HTMLElement>('[data-go=again]')!, r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); });
    const clear = (): Promise<string> => page.evaluate(() => getComputedStyle(document.querySelector('[data-go=again]')!).opacity);
    await mash(page, [], 0.4, ROLL);
    const before = await plate();
    expect(await full()).toBeCloseTo(0.5, 1);
    expect(Number(await clear())).toBeLessThan(0.7);
    await mash(page, [], 0.2, ROLL);
    expect(await full()).toBeCloseTo(0.75, 1);
    expect((await mash(page, [0], 0.1, ROLL)).states).toEqual(['end']);
    // Nor with the mouse
    await page.locator('[data-go=again]').click();
    expect((await mash(page, [], 0.02, ROLL)).states).toEqual(['end']);
    await mash(page, [], 0.6, ROLL);
    expect(await full()).toBe(-1);
    expect(await clear()).toBe('1');
    expect(await plate()).toBe(before);
    await expect(page.locator('[data-go=again]')).not.toContainText('halten');
    await expect(page.locator('[data-go=again] .holding')).toHaveCount(0);
    expect((await mash(page, [0], 0.1, ROLL)).states).toContain('fight');
  });
});

test('on a slow machine nothing is lost: to pause, to choose and to press Enter in one picture', async ({ page }) => {
  await page.goto('/?draw=off&seed=2&language=en#play=keys');
  await started(page);
  const seen = await page.evaluate(() => {
    const { flow } = window.morituri, press = (...codes: string[]): void => { for (const code of codes) for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code })); }, out: string[] = [];
    press('Escape'); flow.picture(0.1); out.push(`${flow.state} ${flow.menu.open}`);
    // For half a second the pause takes nothing
    press('Enter'); flow.picture(0.1); out.push(`${flow.state} ${flow.menu.open}`);
    flow.picture(0.5); press('Enter'); flow.picture(0.1); out.push(`${flow.state} ${flow.menu.open}`);
    press('Escape'); flow.picture(0.1); flow.picture(0.5);
    press('ArrowUp', 'Enter'); flow.picture(0.1); out.push(`${flow.state} ${flow.menu.open}`);
    return out;
  });
  expect(seen).toEqual(['fight true', 'fight true', 'fight false', 'menu true']);
});

test('a page that has just come up: directions count at once, whoever holds the button that begins begins, and nothing else happens', async ({ page }) => {
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  await page.keyboard.press('Enter');
  const seen = await page.evaluate(() => {
    const { flow } = window.morituri, key = (type: string, code: string): void => { window.dispatchEvent(new KeyboardEvent(type, { code })); }, press = (code: string): void => { key('keydown', code); key('keyup', code); flow.picture(0.02); };
    const out: unknown[] = [];
    flow.toMenu();
    press('ArrowUp'); out.push(flow.menu.young, flow.menu.at);
    press('Enter'); press('Escape'); press('KeyN'); out.push(flow.menu.young, flow.menu.at);
    press('ArrowDown'); out.push(flow.menu.at);
    // One press, from the first moment on, and never let go
    flow.toMenu();
    key('keydown', 'Enter'); flow.picture(0.02); out.push(flow.menu.young, flow.state);
    // They have only just joined, that takes a moment as well
    for (let i = 0; i < 120; i++) flow.picture(0.02);
    out.push(flow.state);
    return out;
  });
  expect(seen).toEqual([true, 'grade', true, 'grade', 'fight', true, 'menu', 'fight']);
});

test('with the keyboard alone, and a second one at it', async ({ page }) => {
  await page.goto('/?draw=off&seed=2&language=en');
  await started(page);
  await page.keyboard.press('Space');
  await page.getByRole('button', { name: 'Second at the keyboard' }).click();
  await expect(page.locator('.place:not(.bot):not(.free)')).toHaveCount(2);
  await deaf(page, 0);
  // Each with the key that is theirs in the fight: the left one is ready, the right one is the last and holds on
  const sure = page.locator('.place.ready .name');
  await page.keyboard.press('KeyD');
  await page.keyboard.press('Space');
  await expect(sure).toHaveText(['Flamma']);
  await page.keyboard.down('Enter');
  await expect.poll(() => page.evaluate(() => window.morituri.flow.state)).toBe('fight');
  await page.keyboard.up('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByText('Pause')).toBeVisible();
  // Enter is how the second one rolls: it closes nothing before the keyboard has rested
  await page.keyboard.press('Enter');
  // Not before a picture has seen it
  await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
  await expect(page.getByText('Pause')).toBeVisible();
  await deaf(page, 0);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.morituri.flow.state)).toBe('menu');
});

test('from the lobby: everybody is there, the result, again, and back', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'controller', pad: 0 }, { name: 'Ben', input: 'controller' }, { name: 'Cem', input: 'keyboard' }] });
  try {
    const frame = await lobby.frame(), state = (): Promise<string> => frame.evaluate(() => window.morituri.flow.state);
    await expect(lobby.game().getByText('Ada')).toBeVisible();
    // On the button stands what whoever is there has in the hand: a phone has words
    const fight = lobby.game().getByRole('button', { name: 'Kämpfen' });
    await expect(fight.locator('svg')).toHaveCount(1);
    await calm(frame);
    await lobby.press('Ben', 'y');
    await expect(fight).toContainText('OK');
    lobby.hold('Ada', { buttons: ['a'] });
    await expect.poll(state).toBe('fight');
    lobby.hold('Ada');
    lobby.pause();
    await expect.poll(() => frame.evaluate(() => window.morituri.game.paused)).toBe(true);
    lobby.resume();
    await expect.poll(() => frame.evaluate(() => window.morituri.game.paused)).toBe(false);
    expect(await until(frame, 'end')).toBe(true);
    await expect.poll(() => lobby.results.length).toBe(1);
    expect(Object.keys(lobby.results[0]!.points).sort()).toEqual(['Ada', 'Ben', 'Cem'].map((n) => lobby.idOf(n)).sort());
    await deaf(frame, 0);
    await lobby.press('Ben', 'a');
    await expect.poll(state).toBe('fight');
    lobby.check();
  } finally { await lobby.close(); }
});

/** A Pro Controller as a browser shows it that does not know it: the order of the Linux kernel, and the cross is two axes */
const unknown = (w: Page | Frame, axes: number[], ...pressed: number[]): Promise<void> => w.evaluate(([a, on]) => {
  const pad = { index: 0, id: '057e-2009-Pro Controller', connected: true, mapping: '', axes: a, buttons: Array.from({ length: 14 }, (_, i) => ({ pressed: on.includes(i), value: Number(on.includes(i)) })) };
  Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
}, [axes, pressed] as const);
const REST = [0, 0, 0, 0, 0, 0];
/** The left button, shoulders, triggers, the right stick and the cross do what they do on every other controller */
async function allButtons(w: Page | Frame, device: string): Promise<void> {
  const read = (): Promise<Input> => w.evaluate((d) => (window.morituri.flow as unknown as Inside).options.devices.read(d), device);
  // Let go once: what was held when the fight began does not count
  await unknown(w, REST);
  await read();
  for (const [button, expected] of [[3, { take: true }], [5, {}], [13, { block: true }], [6, { throw: true }], [7, { block: true }], [8, { strike: true }]] as const) {
    await unknown(w, REST, button);
    expect(await read()).toMatchObject({ strike: false, block: false, throw: false, take: false, ...expected });
  }
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    await unknown(w, [0, 0, 0, 0, x, y]);
    expect(await read()).toMatchObject({ moveX: x, moveY: y });
  }
  // Minus does nothing, plus pauses
  const open = (): Promise<boolean> => w.evaluate(() => { window.morituri.flow.picture(0.1); return window.morituri.flow.menu.open; });
  for (const [button, pauses] of [[9, false], [10, true]] as const) {
    await unknown(w, REST);
    await open();
    await unknown(w, REST, button);
    expect(await open()).toBe(pauses);
  }
  // The cross goes through the menu
  await deaf(w, 0);
  await unknown(w, REST);
  await open();
  const at = (): Promise<string | null> => w.evaluate(() => window.morituri.flow.menu.at);
  expect(await at()).toBe('on');
  await unknown(w, [0, 0, 0, 0, 0, 1]);
  await open();
  expect(await at()).toBe('how');
}

test('a Switch controller the browser does not know, without a lobby', async ({ page }) => {
  await page.goto('/?draw=off&seed=3');
  await started(page);
  await unknown(page, REST, 1);
  await expect.poll(() => page.evaluate(() => window.morituri.flow.roster.people().length)).toBe(1);
  await page.evaluate(() => window.morituri.flow.fight(true));
  await allButtons(page, 'pad-0');
});

test('a Switch controller in the lobby: the right sign before the first press, and all buttons without the standard mapping', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'controller', pad: 0 }] });
  try {
    // The lobby of the tests does not say what the controller is called, and the browser shows nothing before the first press
    await lobby.page().addInitScript(() => {
      Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true });
      addEventListener('message', (e: MessageEvent<{ seats?: { padId?: string }[] }>) => { for (const s of e.data?.seats ?? []) s.padId = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'; }, true);
    });
    await lobby.reload();
    const frame = await lobby.frame(), id = lobby.idOf('Ada');
    /** Which of the four buttons is lit */
    const lit = (within: string): Promise<string | undefined> => lobby.game().locator(`${within} .glyph circle[r="8.5"]`).first().evaluate((e) => `${e.getAttribute('cx')} ${e.getAttribute('cy')}`);
    expect(await lit('[data-go=fight]')).toBe('24 38');
    await frame.evaluate(() => window.morituri.flow.fight(true));
    await frame.evaluate(() => window.morituri.flow.pause());
    expect(await lit('[data-go=on]')).toBe('24 38');
    expect(await frame.evaluate((d) => (window.morituri.flow as unknown as Inside).options.devices.kind(d), `seat-${id}`)).toBe('nintendo');
    await frame.evaluate(() => { (window.morituri.flow as unknown as { goOn(): void }).goOn(); });
    await allButtons(frame, `seat-${id}`);
    lobby.check();
  } finally { await lobby.close(); }
});

test('20 taps on a phone, each over before the next picture, are 20 strikes', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'controller' }] });
  try {
    const frame = await lobby.frame(), person = lobby.idOf('Ada');
    await frame.evaluate(() => window.morituri.flow.fight(true));
    // The game says when, so that a slow machine cannot put two taps into one picture. Both messages are there before the next one.
    await lobby.page().evaluate((id) => {
      addEventListener('message', ({ data, source, origin }) => {
        if (data !== 'tap') return;
        for (const on of [1, 0]) source!.postMessage({ couchgames: 1, t: 'pad', person: id, buttons: Array.from({ length: 17 }, (_, i) => (i === 7 ? on : 0)), axes: [0, 0, 0, 0] }, { targetOrigin: origin });
      });
    }, person);
    const strikes = await frame.evaluate((id) => new Promise<number>((done) => {
      const { game, flow } = window.morituri, devices = (flow as unknown as Inside).options.devices, read = devices.read.bind(devices);
      let count = 0, held = false, pictures = 0;
      devices.read = (device) => {
        const input = read(device), now = input.strike;
        if (device === `seat-${id}` && now && !held) count++;
        held = now;
        return input;
      };
      const next = (): void => {
        if (!game.world || flow.menu.open) { done(-1); return; }
        // Whoever dies in between still presses
        if (pictures % 4 === 0 && pictures < 80) parent.postMessage('tap', '*');
        if (++pictures > 100) done(count); else requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    }), person);
    expect(strikes).toBe(20);
    lobby.check();
  } finally { await lobby.close(); }
});

test('back to the lobby with a controller alone, from every menu, and at one screen there is no server', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'controller', pad: 0 }, { name: 'Ben', input: 'controller' }] });
  const sockets: string[] = [];
  lobby.page().on('websocket', (s) => sockets.push(s.url()));
  try {
    let frame = await lobby.frame();
    const asked = (): Promise<boolean> => frame.evaluate(() => (window.morituri.flow as unknown as { options: { lobby: { paused: boolean } } }).options.lobby.paused);
    // Only a fight is something to lose, without one the lobby takes everybody back at once
    const leave = async (asks: boolean, ...ways: Button[]): Promise<void> => {
      const way = lobby.game().locator('[data-go="leave"]');
      await expect(way).toBeVisible();
      await deaf(frame, 0);
      for (const go of ways) await lobby.press('Ben', go);
      await expect(way).toHaveClass(/\bon\b/);
      await lobby.press('Ben', 'a');
      if (!asks) { await expect.poll(() => lobby.playing).toEqual([]); return; }
      await expect.poll(asked).toBe(true);
      lobby.resume();
      await expect.poll(asked).toBe(false);
    };
    expect(await frame.evaluate(() => (window.morituri.flow as unknown as { options: { line: unknown } }).options.line)).toBe(null);
    await leave(false, 'down', 'right', 'right');
    await lobby.begin();
    frame = await lobby.frame();
    await started(frame);
    await frame.evaluate(() => window.morituri.flow.fight(true));
    await lobby.press('Ben', 'start');
    await leave(true, 'up');
    await frame.evaluate(() => { (window.morituri.flow as unknown as { goOn(): void }).goOn(); });
    expect(await until(frame, 'end')).toBe(true);
    await leave(false, 'right', 'right');
    expect(sockets.filter((s) => new URL(s).pathname === '/ws' && s.includes(new URL(baseURL!).port))).toEqual([]);
    lobby.check();
  } finally { await lobby.close(); }
});

test('a mouse that only lies there chooses nothing and is not seen, one that is moved does', async ({ page }) => {
  const pads = await controllers(page);
  await choose(page, SHORT);
  await page.goto('/?draw=off&seed=3');
  await started(page);
  await pads.plug(0);
  await pads.press(0, YES);
  const at = (): Promise<string | null> => page.evaluate(() => (window.morituri.flow as unknown as { menu: { at: string | null } }).menu.at), hidden = (): Promise<boolean> => page.evaluate(() => getComputedStyle(document.querySelector('.menu')!).cursor === 'none');
  const middle = async (go: string): Promise<{ x: number; y: number }> => { const r = (await page.locator(`[data-go="${go}"]`).boundingBox())!; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  await expect(page.locator('[data-go=rules]')).toBeVisible();
  await deaf(page, 0);
  const rules = await middle('rules');
  await page.mouse.move(5, 5);
  await page.mouse.move(rules.x, rules.y, { steps: 5 });
  expect([await at(), await hidden()]).toEqual(['rules', false]);
  // Under the pointer another menu appears, and everything in it is drawn anew with every change
  await pads.press(0, YES);
  await expect(page.locator('[data-go=rules]')).toHaveCount(0);
  const begin = (await at())!, all = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.menu [data-go]')).map((e) => e.dataset['go']!));
  const other = all.find((go) => go !== begin)!, there = await middle(other);
  await page.mouse.move(there.x, there.y, { steps: 5 });
  expect(await at()).toBe(other);
  await pads.press(0, DOWN);
  const chosen = await at();
  expect([chosen === other, await hidden()]).toEqual([false, true]);
  await page.evaluate(() => { (window.morituri.flow as unknown as { refresh(): void }).refresh(); });
  await page.mouse.move(there.x + 2, there.y + 1);
  await page.mouse.move(there.x, there.y);
  await page.waitForTimeout(100);
  expect([await at(), await hidden()]).toEqual([chosen, true]);
  await page.mouse.move(there.x + 14, there.y);
  expect([await at(), await hidden()]).toEqual([other, false]);
});

test('the sound lab and back, and what was chosen there stays', async ({ page }) => {
  await page.goto('/?draw=off&seed=2&language=de');
  await started(page);
  await page.getByRole('button', { name: 'Einstellungen' }).click();
  await page.getByText('Musikstil').click();
  await expect(page.getByText('Orchester')).toBeVisible();
  await page.getByRole('button', { name: 'Klanglabor' }).click();
  await expect(page.getByRole('button', { name: 'Zurück zum Spiel' })).toBeVisible();
  await page.evaluate(() => { (window as unknown as { morituriSoundLab: { soundVariants: Record<string, string> } }).morituriSoundLab.soundVariants['clash'] = 'b'; });
  await page.keyboard.press('Escape');
  await started(page);
  expect(await page.evaluate(() => [localStorage.getItem('morituri-sounds'), localStorage.getItem('morituri')].join())).toMatch(/"clash":"b".*"musicKind":"library"/);
});

test('a phone that is a controller is closed: still at once, a pause after two seconds, and it goes on when the phone is back', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'controller' }] });
  try {
    const frame = await lobby.frame(), ben = lobby.idOf('Ben'), paused = (): Promise<boolean> => frame.evaluate(() => window.morituri.game.paused);
    // The real lobby says the same again and again
    const talk = async (seconds: number): Promise<void> => { for (let i = 0; i < seconds * 5; i++) { lobby.hold('Ben', { left: [1, 0] }); await lobby.game().locator('body').evaluate(() => new Promise((done) => { setTimeout(done, 200); })); } };
    await expect(lobby.game().getByText('Ada')).toBeVisible();
    await frame.evaluate(() => { window.morituri.flow.fight(true); window.morituri.game.step(200); window.morituri.game.auto = true; });
    await talk(2);
    expect(await paused()).toBe(false);
    const before = await frame.evaluate((id) => {
      const { game, flow } = window.morituri, me = game.world!.fighters.find((f) => f.person === id)!, read = (flow as unknown as { read(): Map<string, { moveX: number }> }).read.bind(flow), out: Record<string, number> = {};
      const from = performance.now();
      return new Promise<Record<string, number>>((done) => {
        const look = (): void => {
          const now = (performance.now() - from) / 1000;
          if (!read().get(id)?.moveX) out['still'] ??= now;
          if (me.safe) out['safe'] ??= now;
          if (game.paused) out['paused'] ??= now;
          if (game.paused || now > 5) done(out); else requestAnimationFrame(look);
        };
        look();
      });
    }, ben);
    expect(before['still']).toBeLessThan(1.3);
    expect(before['safe']).toBeLessThan(1.3);
    expect(before['paused']).toBeGreaterThan(1.2);
    expect(before['paused']).toBeLessThan(2.8);
    await expect(lobby.game().getByText('Ben: Controller weg')).toBeVisible();
    await talk(1.5);
    await expect(lobby.game().getByText('Ben: Controller weg')).toBeHidden();
    await Promise.all([talk(4), expect.poll(paused).toBe(false)]);
    // Without them, and they come back for the next round
    await expect.poll(paused).toBe(true);
    await deaf(frame, 0);
    await lobby.game().locator('[data-go=without]').click();
    await lobby.game().locator('[data-go=yes]').click();
    expect(await frame.evaluate((id) => window.morituri.flow.roster.people().some((p) => p.id === id), ben)).toBe(false);
    await talk(1.5);
    expect(await frame.evaluate((id) => window.morituri.flow.roster.people().some((p) => p.id === id), ben)).toBe(true);
    lobby.check();
  } finally { await lobby.close(); }
});

test('nobody looks at the phones: a controller on a phone is gone, whoever plays with something else goes on', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'controller' }, { name: 'Cem', input: 'controller', pad: 0 }] });
  try {
    const frame = await lobby.frame(), paused = (): Promise<boolean> => frame.evaluate(() => window.morituri.game.paused), gone = lobby.game().getByText(': Controller weg');
    await expect(lobby.game().getByText('Ada')).toBeVisible();
    await frame.evaluate(() => { window.morituri.flow.fight(true); window.morituri.game.step(200); window.morituri.game.auto = true; });
    // The keyboard and the controller are at the screen, wherever the phones are
    await frame.evaluate(() => { const list = navigator.getGamepads().slice(); Object.defineProperty(navigator, 'getGamepads', { value: () => list, configurable: true }); });
    await lobby.sleep('Ada');
    await lobby.sleep('Cem');
    await expect.poll(() => frame.evaluate(() => (window.morituri.flow as unknown as { options: { lobby: { group: { people: { here: boolean }[] } } } }).options.lobby.group.people.filter((p) => !p.here).length)).toBe(2);
    await lobby.page().waitForTimeout(300);
    expect(await paused()).toBe(false);
    // The lobby says it as soon as it knows
    await lobby.sleep('Ben');
    await expect(gone).toHaveText('Ben: Controller weg');
    expect(await paused()).toBe(true);
    await lobby.wake('Ben');
    await expect(gone).toBeHidden();
    await expect(lobby.game().getByText('3', { exact: true })).toBeVisible();
    expect(await paused()).toBe(true);
    await expect.poll(paused).toBe(false);
    // Unplugged, or an empty battery: the phone is awake and says nothing about it
    await lobby.wake('Cem');
    await expect.poll(paused).toBe(false);
    const list = await frame.evaluateHandle(() => navigator.getGamepads());
    await frame.evaluate(() => { Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true }); });
    await expect(gone).toHaveText('Cem: Controller weg');
    expect(await paused()).toBe(true);
    await list.evaluate((pads) => { Object.defineProperty(navigator, 'getGamepads', { value: () => pads, configurable: true }); });
    await expect(gone).toBeHidden();
    await expect(lobby.game().getByText('3', { exact: true })).toBeVisible();
    await expect.poll(paused).toBe(false);
    lobby.check();
  } finally { await lobby.close(); }
});

test('whoever still chooses a figure has a place but does not fight, and nobody begins without them by accident', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&seed=3`, shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'controller' }] });
  try {
    const frame = await lobby.frame(), ben = lobby.idOf('Ben'), page = lobby.page(), fight = lobby.game().locator('[data-go=fight]');
    const fights = (): Promise<string[]> => frame.evaluate(() => window.morituri.game.inRound.map((p) => p.id)), state = (): Promise<string> => frame.evaluate(() => window.morituri.flow.state);
    await expect(fight).toContainText('Kämpfen');
    lobby.choosing('Ben');
    await expect(fight).toContainText('Wartet auf Ben');
    await expect(lobby.game().locator('.place.choosing')).toHaveText('Ben');
    // The place is Ben's and not one of a bot
    await expect(lobby.game().locator('.place.bot')).toHaveCount(2);
    // Ada decides for all, so they could go ahead: not with a tap, and the button says so
    await expect(fight).toContainText('ohne Warten starten');
    await page.keyboard.press('Enter');
    await expect(lobby.game().locator('.place.choosing')).toBeVisible();
    await page.waitForTimeout(900);
    expect(await state()).toBe('menu');
    lobby.choosing('Ben', false);
    await expect(fight).toContainText('Kämpfen');
    // Put away in the middle of it: after 20 seconds the others may begin
    lobby.choosing('Ben');
    await expect(fight).toContainText('Wartet auf Ben');
    const pass = (seconds: number): Promise<void> => frame.evaluate((s) => { for (let i = 0; i < s * 2; i++) (window.morituri.flow.roster as unknown as { pass(n: number): void }).pass(0.5); }, seconds);
    await pass(18);
    await expect(fight).toContainText('Wartet auf Ben');
    await pass(3);
    await expect(fight).toContainText('Kämpfen');
    await fight.click();
    await expect.poll(state).toBe('fight');
    expect(await fights()).not.toContain(ben);
    // Done: the next round. And whoever chooses another one in the middle of a match stays in it.
    lobby.choosing('Ben', false);
    await expect.poll(() => frame.evaluate((id) => window.morituri.game.people.some((p) => p.id === id), ben)).toBe(true);
    expect(await fights()).not.toContain(ben);
    lobby.choosing('Ben');
    await page.waitForTimeout(300);
    expect(await frame.evaluate((id) => window.morituri.game.people.some((p) => p.id === id), ben)).toBe(true);
    expect(await frame.evaluate(() => window.morituri.game.paused)).toBe(false);
    lobby.check();
  } finally { await lobby.close(); }
});
