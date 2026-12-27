/**
 * A press can be over after one picture: a phone delivers in bursts, and then the lobby shows a tap for one picture only. The rules do
 * not ask in every picture, on a screen with 120 of them only in every second. So a press waits here until they have seen it.
 */
import type { Pad } from 'couchgames-sdk';

type Buttons = Pad['buttons'];
/** Seconds. Longer ago than that it was meant for something else. */
const KEEP = 0.25;
/** From here on a button counts as pressed */
export const HALF = 0.35;

export class Taps {
  private before: boolean[] = [];
  /** What the rules were told last */
  private told: boolean[] = [];
  /** Seconds for which a press still waits, by button */
  private readonly waits = new Map<number, number>();

  /** For every picture */
  look(buttons: Buttons, seconds: number): void {
    for (const [i, left] of this.waits) if (left > seconds) this.waits.set(i, left - seconds); else this.waits.delete(i);
    buttons.forEach(({ value }, i) => { if (value > HALF && !this.before[i]) this.waits.set(i, KEEP); });
    this.before = buttons.map((b) => b.value > HALF);
  }
  /** For the rules. Every press is new for them: if they still think the button is held, it is let go first. */
  tell(buttons: Buttons): Buttons {
    const out = buttons.map((b, i) => {
      if (!this.waits.has(i)) return b;
      if (this.told[i]) return { pressed: false, value: 0 };
      this.waits.delete(i);
      return b.value > HALF ? b : { pressed: true, value: 1 };
    });
    this.told = out.map((b) => b.value > HALF);
    // Whatever they know already is no news in the next picture
    this.told.forEach((on, i) => { if (on) this.before[i] = true; });
    return out;
  }
  /** What was pressed until now belongs to something else */
  forget(): void { this.waits.clear(); this.told = []; }
}
