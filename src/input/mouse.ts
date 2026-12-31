/**
 * The mouse in the hand of the one person at the keyboard: it aims, its left button strikes and its right one blocks. Nobody chooses that anywhere.
 * Moving it in the fight is enough, until somebody has used the hands of the keyboard: from then on only a click brings it back.
 * A touchpad below the hands is brushed all the time, and a tap on it right after a key is no click either.
 */
export interface Point { x: number; y: number }

/** Pixels within so many seconds: a bump against the table is less */
const MOVED = 40, WITHIN = 0.5;
/** Seconds since the last hand key in which a click is not meant */
const QUIET = 1.5;
/** The hands of the keyboard: whoever uses them looks where they walk */
const HANDS: readonly string[] = ['KeyJ', 'KeyK', 'KeyU', 'KeyI'];
/** As in PointerEvent.buttons */
const BUTTONS: readonly (readonly [number, string])[] = [[1, 'Mouse0'], [2, 'Mouse2']];

export class Mouse {
  /** Somebody aims with it */
  on = false;
  /** Where it is, in pixels of the page. Outside of the page the last place counts. */
  at: Point | null = null;
  /** Only in a fight, and only with one person at the keyboard */
  private plays = false;
  private down = 0;
  private path: (Point & { time: number })[] = [];
  /** When a hand of the keyboard was used for the last time */
  private keys: number | null = null;

  constructor(private readonly press: (code: string) => void, private readonly release: (code: string) => void) {}

  play(on: boolean): void {
    if (this.plays === on) return;
    this.plays = on;
    this.path = [];
    if (!on) this.letGo();
  }
  /** Moved, pressed or let go. down: all buttons that are pressed now. sign: over a button of the page, a press belongs to that. */
  tell(x: number, y: number, down: number, time: number, sign = false): void {
    const moved = this.at?.x !== x || this.at.y !== y, before = this.down;
    this.at = { x, y };
    this.down = down;
    if (moved && this.plays && !this.on && this.keys === null) this.follow({ x, y, time });
    for (const [bit, code] of BUTTONS) {
      if (before & bit && !(down & bit)) this.release(code);
      if (!(down & bit) || before & bit || !this.plays || sign) continue;
      if (!this.on && this.keys !== null && time - this.keys < QUIET) continue;
      this.on = true;
      this.press(code);
    }
  }
  /** It comes back somewhere else, which is no way it has gone */
  left(): void { this.path = []; }
  key(code: string, time: number): void {
    if (!this.plays || !HANDS.includes(code)) return;
    this.keys = time;
    if (this.on) this.letGo();
    this.on = false;
  }
  private letGo(): void { for (const [, code] of BUTTONS) this.release(code); }
  private follow(now: Point & { time: number }): void {
    this.path = [...this.path.filter((p) => now.time - p.time <= WITHIN), now];
    this.on = this.path.some((p) => Math.hypot(now.x - p.x, now.y - p.y) >= MOVED);
  }
}

export function listenToMouse(mouse: Mouse): void {
  // A second button that is pressed while the first one is held only comes as a move, so every event says all of them
  const tell = (e: PointerEvent): void => { if (e.pointerType === 'mouse') mouse.tell(e.clientX, e.clientY, e.buttons, performance.now() / 1000, e.target instanceof Element && !!e.target.closest('button')); };
  for (const type of ['pointermove', 'pointerdown', 'pointerup', 'pointercancel'] as const) addEventListener(type, tell, true);
  addEventListener('pointerout', (e) => { if (!e.relatedTarget) mouse.left(); });
  // In a frame the keys only come after a click
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') focus(); }, true);
  addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('dragstart', (e) => e.preventDefault());
  // The wheel would begin to scroll, and the buttons at the side leave the page
  for (const type of ['mousedown', 'mouseup'] as const) addEventListener(type, (e) => { if (e.button === 1 || e.button > 2) e.preventDefault(); });
  addEventListener('keydown', (e) => { if (!e.repeat) mouse.key(e.code, performance.now() / 1000); }, true);
}
