/** A real mouse in the frame of the lobby, beside somebody with a controller: the pointer aims, the buttons strike, the keys walk. */
import { expect, test } from '@playwright/test';
import { openLobby } from 'couchgames-sdk/playwright';
import { placeOf, started, steps } from './helpers';

const RISE = 151;

test('aims with the mouse and walks with the keys, until the hands of the keyboard are used', async ({ browser, baseURL }) => {
  const lobby = await openLobby(browser, { game: `${baseURL}/?draw=off&measure=on&arena=sands&seed=1`, shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'controller', pad: 0 }] });
  try {
    const frame = await lobby.frame(), ada = lobby.idOf('Ada'), ben = lobby.idOf('Ben'), page = frame.page();
    await started(frame);
    lobby.hold('Ben', { buttons: ['a'] });
    await expect.poll(() => frame.evaluate(() => window.morituri.flow.state)).toBe('fight');
    lobby.hold('Ben', {});
    await steps(frame, RISE);
    // Bots push, and whoever lies on the ground cannot turn: nothing hits her here
    await frame.evaluate((id) => { window.morituri.game.world!.fighters.find((f) => f.person === id)!.safe = 99; }, ada);
    const box = (await (await frame.frameElement()).boundingBox())!;
    const picture = (): Promise<void> => frame.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
    /** Moves the mouse there, metres away from the gladiator, chest high */
    const point = async (dx: number, dy: number): Promise<void> => {
      const { x, y } = await placeOf(frame, ada);
      const at = await frame.evaluate(([a, b]) => (window.morituri as unknown as { measure: { spot(x: number, y: number, h: number): { x: number; y: number } } }).measure.spot(a, b, 1), [x + dx, y + dy] as const);
      await page.mouse.move(box.x + at.x, box.y + at.y, { steps: 4 });
      await picture();
    };
    const angle = (who: string): Promise<number> => frame.evaluate((id) => window.morituri.game.world!.fighters.find((f) => f.person === id)!.angle, who);
    const off = async (to: number): Promise<number> => { const a = await angle(ada); return Math.abs(Math.atan2(Math.sin(a - to), Math.cos(a - to))); };
    const aims = (): Promise<boolean> => frame.evaluate(() => document.documentElement.classList.contains('aims'));

    const bens = await angle(ben);
    await point(0, -3);
    await point(3, 0);
    expect(await aims()).toBe(true);
    expect(await frame.evaluate(() => getComputedStyle(document.body).cursor)).toContain('data:image/svg');
    await steps(frame, 60);
    expect(await off(0)).toBeLessThan(0.1);
    await point(0, 3);
    await steps(frame, 60);
    expect(await off(Math.PI / 2)).toBeLessThan(0.1);
    expect(await angle(ben)).toBeCloseTo(bens);

    // A press, which also gives the frame the keys. No menu of the browser on the right button.
    await frame.evaluate(() => { addEventListener('contextmenu', (e) => { Object.assign(window, { menu: e.defaultPrevented }); }); });
    const swings = (): Promise<string> => frame.evaluate((id) => window.morituri.game.world!.fighters.find((f) => f.person === id)!.state, ada);
    await page.mouse.down({ button: 'right' });
    await steps(frame, 3);
    await page.mouse.up({ button: 'right' });
    expect(await swings()).not.toBe('free');
    expect(await frame.evaluate(() => (window as unknown as { menu?: boolean }).menu)).toBe(true);
    await steps(frame, 90);
    expect(await swings()).toBe('free');

    // Sideways, and still looking at the pointer
    const before = await placeOf(frame, ada);
    await page.keyboard.down('KeyD');
    await steps(frame, 20);
    await page.keyboard.up('KeyD');
    const { width } = await frame.evaluate(() => window.morituri.game.world!.arena);
    expect(((await placeOf(frame, ada)).x - before.x + width) % width).toBeGreaterThan(0.6);
    expect(await off(Math.PI / 2)).toBeLessThan(0.7);

    // The keys alone, at once, and the mouse that is still moved a little takes nothing away
    await page.keyboard.press('KeyJ');
    await picture();
    expect(await aims()).toBe(false);
    await steps(frame, 90);
    await point(-3, 0);
    expect(await aims()).toBe(false);
    await page.keyboard.down('KeyD');
    await steps(frame, 40);
    await page.keyboard.up('KeyD');
    expect(await off(0)).toBeLessThan(0.1);
    lobby.check();
  } finally { await lobby.close(); }
});
