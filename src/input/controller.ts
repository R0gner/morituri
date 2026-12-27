/**
 * A controller, or a phone that is one. Buttons by their place in the standard Gamepad.
 * Left stick or cross: walk. Right stick: look. Triggers: the hands. Shoulders: throw. Lower or right button: roll. Left button: jump on.
 */
import { kindOfPad, type Pad } from 'couchgames-sdk';
import { emptyInput, type Input } from '../sim';
import { HALF } from './taps';

/** phone: the lobby draws it, with the names of its buttons from public/couchgame.json */
export type PadKind = 'nintendo' | 'pad' | 'phone';
/** By what the browser calls it */
export const kindOf = (id = ''): PadKind => kindOfPad(id) || 'pad';

const DEAD = 0.2;
const LOWER = 0, RIGHT = 1, LEFT = 2, LB = 4, RB = 5, LT = 6, RT = 7, CROSS_UP = 12, CROSS_DOWN = 13, CROSS_LEFT = 14, CROSS_RIGHT = 15;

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
  return { ...emptyInput(), moveX, moveY, lookX, lookY, hand: [on(LT), on(RT)], throw: [on(LB), on(RB)], roll: on(LOWER) || on(RIGHT), jump: on(LEFT) };
}
