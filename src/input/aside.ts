/**
 * What a page has for itself while somebody fights: the cross, minus and plus of a controller, and the right stick pressed. A short press asks for
 * something that the stick or the cross answers, held it goes on until it is let go. The page says what it waits for, and only that is taken from the fight.
 */
import type { Pad } from 'couchgames-sdk';

export type Spare = 'up' | 'down' | 'left' | 'right' | 'mark' | 'fold' | 'ask' | 'hold' | 'done' | 'drop';
/** What the page waits for. answer: a direction, also from the right stick. drop: the left button, that throws something away. */
export interface Waits { answer: boolean; drop: boolean }

const BUTTONS: Readonly<Record<number, Spare>> = { 8: 'mark', 9: 'fold', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const LEFT = 2, STICK = 11, FREE = { pressed: false, value: 0 };
/** Seconds from which on the stick is held and not only pressed */
export const HELD = 0.35;
/** The stick answers once it has been in the middle: whoever looks somewhere with it does not mean that, and it jumps while it is pressed */
const MIDDLE = 0.35, FAR = 0.65;

const wayOf = (x: number, y: number): Spare => {
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
};

/** One controller */
export class Aside {
  private before: readonly boolean[] = [];
  /** Seconds since the stick was pressed. -1: it is not, or it does not count any more. */
  private since = -1;
  private holds = false;
  private middle = false;
  /** The left button has thrown something away: until it is let go it does not belong to the fight either */
  private dropped = false;

  /** For every picture, before forFight() */
  next({ buttons, axes }: Pad, waits: Waits, seconds: number): Spare[] {
    const now = buttons.map((b) => b.pressed), out: Spare[] = [], began = (i: number): boolean => !!now[i] && !this.before[i];
    for (const [i, what] of Object.entries(BUTTONS)) if (began(Number(i))) out.push(what);
    if (waits.drop && began(LEFT)) { out.push('drop'); this.dropped = true; }
    if (!now[LEFT]) this.dropped = false;
    this.answer(axes[2] ?? 0, axes[3] ?? 0, waits.answer && !now[STICK], out);
    if (began(STICK)) { this.since = 0; out.push('ask'); } else this.goesOn(!!now[STICK], waits.answer, seconds, out);
    this.before = now;
    return out;
  }
  private answer(x: number, y: number, counts: boolean, out: Spare[]): void {
    const far = Math.hypot(x, y);
    if (!counts) { this.middle = false; return; }
    if (far < MIDDLE) this.middle = true;
    if (!this.middle || far < FAR) return;
    this.middle = false;
    out.push(wayOf(x, y));
  }
  private goesOn(pressed: boolean, asked: boolean, seconds: number, out: Spare[]): void {
    if (!pressed) {
      if (this.holds) out.push('done');
      this.since = -1;
      this.holds = false;
      return;
    }
    if (this.since < 0 || this.holds) return;
    this.since += seconds;
    // Somebody has answered while they still pressed it
    if (!asked) this.since = -1;
    if (this.since < HELD) return;
    this.holds = true;
    out.push('hold');
  }

  /** The buttons that are left for the fight */
  forFight(pad: Pad): Pad {
    return { ...pad, buttons: pad.buttons.map((b, i) => (i in BUTTONS || i === STICK || (i === LEFT && this.dropped) ? FREE : b)) };
  }
  /** Where the right stick looks. While it answers whoever looked somewhere still does. */
  forLook(pad: Pad, waits: Waits): Pad {
    if (!waits.answer) return pad;
    return { ...pad, axes: [pad.axes[0] ?? 0, pad.axes[1] ?? 0, 0, 0], buttons: pad.buttons.map((b, i) => (i === STICK ? { pressed: true, value: 1 } : b)) };
  }
}
