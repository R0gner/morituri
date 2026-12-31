/**
 * A controller, or a phone that is one. Buttons by their place in the standard Gamepad.
 * Left stick or cross: walk. Right stick: look. Right trigger: strike. Left trigger, or the right stick pressed: block, and it still looks (Look).
 * Right shoulder: throw. Left button: pick up, held it swaps. Lower button: roll. Right button: jump on.
 */
import { kindOfPad, type Pad } from 'couchgames-sdk';
import { emptyInput, type Input } from '../sim';
import { HALF } from './taps';

/** phone: the lobby draws it, with the names of its buttons from public/couchgame.json */
export type PadKind = 'nintendo' | 'xbox' | 'pad' | 'phone';
/** By what the browser calls it. pad: nobody knows what is printed on it, or there are no letters. */
export const kindOf = (id = ''): PadKind => kindOfPad(id) || (/xbox|xinput|045e/i.test(id) ? 'xbox' : 'pad');
/** A real controller, not a phone */
export const isPad = (kind: string): boolean => kind === 'nintendo' || kind === 'xbox' || kind === 'pad';

const DEAD = 0.2;
const LOWER = 0, RIGHT = 1, LEFT = 2, RB = 5, LT = 6, RT = 7, RIGHT_STICK = 11, CROSS_UP = 12, CROSS_DOWN = 13, CROSS_LEFT = 14, CROSS_RIGHT = 15;

/** Without the dead zone in the middle, and never longer than 1 */
export function stick(x: number, y: number): [number, number] {
  const far = Math.hypot(x, y);
  if (far <= DEAD) return [0, 0];
  const much = Math.min(1, (far - DEAD) / (0.95 - DEAD));
  return [(x / far) * much, (y / far) * much];
}

export function readController(pad: Pad): Input {
  const value = (i: number): number => pad.buttons[i]?.value ?? 0, on = (i: number): boolean => value(i) > HALF;
  const crossX = Number(on(CROSS_RIGHT)) - Number(on(CROSS_LEFT)), crossY = Number(on(CROSS_DOWN)) - Number(on(CROSS_UP)), far = Math.max(1, Math.hypot(crossX, crossY));
  const [moveX, moveY] = crossX || crossY ? [crossX / far, crossY / far] : stick(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
  const [lookX, lookY] = stick(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
  return { ...emptyInput(), moveX, moveY, lookX, lookY, strike: on(RT), block: on(LT) || isPressed(pad), throw: on(RB), take: on(LEFT), roll: on(LOWER), jump: on(RIGHT) };
}
/** The right stick is pressed down */
const isPressed = (pad: Pad): boolean => (pad.buttons[RIGHT_STICK]?.value ?? 0) > HALF;

/** Seconds: a stick jumps while a thumb presses it or lets go. So long nobody turns, and what counts is where it was so long before. */
const JUMPS = { still: 0.1, before: 0.05 };
/** A thumb that only presses is never quite in the middle: less than this does not aim. And how quickly the look follows, in seconds. */
const PRESSED = { least: 0.3, follows: 0.05 };
/** Where the right stick looks. While it is pressed the last direction stays until the thumb says another one, also in the middle. */
export class Look {
  private at: [number, number] = [0, 0];
  private past: { x: number; y: number; age: number }[] = [];
  private pressed = false;
  private still = 0;

  /** For every picture */
  next(pad: Pad, seconds: number): void {
    const [x, y] = stick(pad.axes[2] ?? 0, pad.axes[3] ?? 0), pressed = isPressed(pad);
    for (const p of this.past) p.age += seconds;
    if (pressed !== this.pressed) {
      const earlier = pressed ? this.past[0] : undefined;
      if (earlier) this.at = [earlier.x, earlier.y];
      this.pressed = pressed;
      this.still = JUMPS.still;
      this.past = [];
    }
    if (!pressed) { this.past.push({ x, y, age: 0 }); while (this.past.length > 1 && this.past[1]!.age >= JUMPS.before) this.past.shift(); }
    if (this.still > 0) { this.still -= seconds; return; }
    if (!pressed) { this.at = [x, y]; return; }
    const far = Math.hypot(x, y), [ax, ay] = this.at;
    if (far < PRESSED.least) return;
    const much = ax || ay ? 1 - Math.exp(-seconds / PRESSED.follows) : 1, nx = ax + (x / far - ax) * much, ny = ay + (y / far - ay) * much;
    // Straight to the other side there is no way between
    this.at = Math.hypot(nx, ny) < 0.1 ? [x / far, y / far] : [nx, ny];
  }
  get(): { lookX: number; lookY: number } { return { lookX: this.at[0], lookY: this.at[1] }; }
}
