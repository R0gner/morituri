/** What devices say to a menu: one command for each press, directions again and again while they are held. */
import type { Pad } from 'couchgames-sdk';
import type { PadKind } from './controller';

/** person: the one special button, for the page of whoever presses it */
export type What = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'pause' | 'person' | 'other';
/** busy: the device has not been let alone yet since the menu opened, this press was meant for the fight */
/** side: which of two at one keyboard, by the keys that are theirs in the fight */
export interface Command { device: string; what: What; busy: boolean; side?: Side }
export type Side = 'keys-left' | 'keys-right';
export const isWay = (what: What): boolean => WAYS.includes(what);
const WAYS: readonly What[] = ['up', 'down', 'left', 'right'];

const FIRST = 0.38, NEXT = 0.13, TILTED = 0.6, PRESSED = 0.5;
const LOWER = 0, RIGHT = 1, LEFT = 2, UPPER = 3, START = 9, CROSS = 12, BUTTONS = 17;

/**
 * As in every game of the lobby (docs/controls.md of Couchgames): the lower button says yes and the left one goes back, whatever is
 * printed on them. The right one does what people of this controller press without looking. A phone has "OK" (0) and "Back" (1) for it.
 */
const meaning = (button: number, kind: PadKind): What => {
  switch (button) {
    case LOWER: return 'ok';
    case RIGHT: return kind === 'nintendo' ? 'ok' : 'back';
    case LEFT: return kind === 'phone' ? 'other' : 'back';
    case UPPER: return 'person';
    case START: return 'pause';
    default: return 'other';
  }
};
function wayOf(pad: Pad): What | null {
  for (let i = 0; i < 4; i++) if (pad.buttons[CROSS + i]?.pressed) return WAYS[i]!;
  const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0;
  if (Math.max(Math.abs(x), Math.abs(y)) < TILTED) return null;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
}

/** One controller, asked for every picture */
export class PadWatch {
  private before: boolean[] | null = null;
  private way: What | null = null;
  private again = 0;
  /** Something is pressed or tilted */
  held = false;
  /** A button that says yes, and the upper one, which nobody needs in a fight */
  ok = false;
  upper = false;

  next(pad: Pad, kind: PadKind, seconds: number): What[] {
    const out: What[] = [], now = Array.from({ length: BUTTONS }, (_, i) => (pad.buttons[i]?.value ?? 0) > PRESSED || !!pad.buttons[i]?.pressed);
    // Browsers show a controller only once something was pressed on it: that press counts as well
    const before = this.before ?? now.map(() => false);
    now.forEach((on, i) => { if (on && !before[i] && (i < CROSS || i >= CROSS + 4)) out.push(meaning(i, kind)); });
    this.before = now;
    const way = wayOf(pad);
    this.again -= seconds;
    if (way && (way !== this.way || this.again <= 0)) { out.push(way); this.again = way === this.way ? NEXT : FIRST; }
    this.way = way;
    this.held = way !== null || now.includes(true);
    this.ok = now.some((on, i) => on && meaning(i, kind) === 'ok');
    this.upper = now[UPPER]!;
    return out;
  }
}

const KEYS: Readonly<Record<string, What>> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  Enter: 'ok', NumpadEnter: 'ok', Space: 'ok', Escape: 'pause', Backspace: 'back', KeyN: 'person', KeyP: 'pause',
};
const SIDES: Readonly<Record<string, Side>> = {
  KeyW: 'keys-left', KeyS: 'keys-left', KeyA: 'keys-left', KeyD: 'keys-left', Space: 'keys-left',
  ArrowUp: 'keys-right', ArrowDown: 'keys-right', ArrowLeft: 'keys-right', ArrowRight: 'keys-right', Enter: 'keys-right', NumpadEnter: 'keys-right',
};
const TYPING: readonly string[] = ['Enter', 'NumpadEnter', 'Escape', 'ArrowUp', 'ArrowDown', 'Tab'];
/** Keys between two pictures, and none of them does what the browser would do with it */
export class KeyWatch {
  private readonly pressed: { what: What; side?: Side }[] = [];
  constructor() {
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      // Whoever types a name means letters, and only these keys are for the menu
      if ((e.target as Element | null)?.tagName === 'INPUT' && !TYPING.includes(e.code)) return;
      const what = KEYS[e.code];
      if (what || e.code === 'Tab') e.preventDefault();
      if (what && (!e.repeat || isWay(what))) this.pressed.push({ what, ...(SIDES[e.code] && { side: SIDES[e.code]! }) });
    });
  }
  next(): { what: What; side?: Side }[] { return this.pressed.splice(0); }
}
