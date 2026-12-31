import type { Frame, Page } from '@playwright/test';
import type { Flow } from '../../src/flow';
import type { Game } from '../../src/game';
import type { Input } from '../../src/sim';

export interface Morituri { game: Game; flow: Flow; hold(person: string, input: Input | null): void }
declare global { interface Window { morituri: Morituri } }

/** The page has started and the first round is there */
export const started = (page: Page | Frame): Promise<unknown> => page.waitForFunction(() => window.morituri?.game.world);
/** So many steps at once, with what the devices say now. After that the clock does nothing any more. */
export const steps = (page: Page | Frame, count: number): Promise<void> => page.evaluate((n) => window.morituri.game.step(n), count);
export const placeOf = (page: Page | Frame, person: string): Promise<{ x: number; y: number }> => page.evaluate((id) => {
  const { x, y } = window.morituri.game.world!.fighters.find((f) => f.person === id)!;
  return { x, y };
}, person);

/** Steps until this menu is there: 'end', after a whole match */
export const until = (page: Page | Frame, state: string): Promise<boolean> => page.evaluate((s) => {
  for (let i = 0; i < 3000 && window.morituri.flow.state !== s; i++) window.morituri.game.step(60);
  window.morituri.game.auto = true;
  return window.morituri.flow.state === s;
}, state);
/** What is chosen before the page opens, as if from another time */
export const choose = async (page: Page, options: object): Promise<void> => { await page.addInitScript((o) => { localStorage.setItem('morituri', o); }, JSON.stringify(options)); };

/** A page that has just come up takes no press for half a second */
export const calm = async (page: Page | Frame): Promise<void> => { await page.waitForFunction(() => !(window as Partial<Window>).morituri?.flow.menu.open || !window.morituri.flow.menu.young); };
/** The same at once, without waiting for it */
export const grown = (page: Page | Frame): Promise<void> => page.evaluate(() => window.morituri.flow.menu.pass(9));

const SWITCH = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
/** Controllers of the page itself. The lobby brings its own. */
export async function controllers(page: Page): Promise<{ plug(index: number, there?: boolean): Promise<void>; press(index: number, button: number): Promise<void>; hold(index: number, button: number): Promise<void> }> {
  await page.addInitScript(() => {
    const pads: unknown[] = [null, null, null, null];
    Object.assign(window, { pads });
    navigator.getGamepads = () => pads as (Gamepad | null)[];
  });
  const set = (index: number, id: string | null, pressed: number): Promise<void> => page.evaluate(([i, name, button]) => {
    (window as unknown as { pads: unknown[] }).pads[i] = name === null ? null
      : { index: i, id: name, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, n) => ({ pressed: n === button, value: Number(n === button) })) };
  }, [index, id, pressed] as const);
  // Two pictures each: one that sees it pressed, one that sees it let go
  const pictures = (): Promise<void> => page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
  return {
    plug: async (index, there = true) => { await set(index, there ? SWITCH : null, -1); await pictures(); },
    /** Until something else is said about this controller. -1: lets go. */
    hold: async (index, button) => { await set(index, SWITCH, button); await pictures(); },
    press: async (index, button) => { await calm(page); await set(index, SWITCH, button); await pictures(); await set(index, SWITCH, -1); await pictures(); },
  };
}
