import type { Frame, Page } from '@playwright/test';
import type { Game } from '../../src/game';
import type { Input } from '../../src/sim';

export interface Morituri { game: Game; hold(person: string, input: Input | null): void }
declare global { interface Window { morituri: Morituri } }

/** The page has started and the first round is there */
export const started = (page: Page | Frame): Promise<unknown> => page.waitForFunction(() => window.morituri?.game.world);
/** So many steps at once, with what the devices say now. After that the clock does nothing any more. */
export const steps = (page: Page | Frame, count: number): Promise<void> => page.evaluate((n) => window.morituri.game.step(n), count);
export const placeOf = (page: Page | Frame, person: string): Promise<{ x: number; y: number }> => page.evaluate((id) => {
  const { x, y } = window.morituri.game.world!.fighters.find((f) => f.person === id)!;
  return { x, y };
}, person);
