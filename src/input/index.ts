/**
 * All devices, by an id: 'keys', 'keys-left', 'keys-right', 'touch', 'pad-0' (a controller of this page), 'seat-<person>' (a controller
 * the lobby has given to somebody, real or a phone). Who has which one is not known here.
 */
import { asStandard, pads, realPad, type Lobby, type Pad } from 'couchgames-sdk';
import { emptyInput, type Input } from '../sim';
import { Aside, type Spare, type Waits } from './aside';
import { kindOf, Look, readController, type PadKind } from './controller';
import { Phone } from './phones';
import { hushKeys, isLayout, keyHeld, keysHeld, listenToKeys, press, readKeyboard, release, type KeyLayout } from './keyboard';
import { KeyWatch, PadWatch, type Command } from './menu';
import { listenToMouse, Mouse, type Point } from './mouse';
import { Taps } from './taps';
import { letGo, readFingers } from './touch';

export { isWay, type Command, type What } from './menu';
export { isPad } from './controller';
export { LAYOUTS, WITH_MOUSE, type KeyLayout } from './keyboard';
export { fingers, letGo } from './touch';
export { type Spare } from './aside';

/** Seconds. Whoever fights presses roll all the time, which is OK in a menu: a device counts there only after nobody has touched it for so long. */
const REST = 0.5;

const ARROWS: readonly string[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

/** How its buttons are drawn and named. mouse: the keyboard, with the mouse next to it. */
export type DeviceKind = KeyLayout | 'mouse' | 'touch' | PadKind;
export const KEYBOARD = 'keys', TOUCH = 'touch';

interface Found { device: string; pad: Pad; kind: PadKind }

const real = (): Gamepad[] => {
  // Safari refuses with an error if the frame may not have controllers
  try { return Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p?.connected); } catch { return []; }
};
/** Some browsers do not know where the buttons of a Nintendo controller are. pads() of the lobby does the same. */
const ofPage = (): Found[] => real().map((pad) => ({ device: `pad-${pad.index}`, pad: asStandard(pad as Pad), kind: kindOf(pad.id) }));
/** The button for the pause, on any controller. For the lab, which has nobody who plays. */
export const anyPause = (): boolean => ofPage().some(({ pad }) => pad.buttons[9]?.pressed);

/** The lobby knows what the controller is called, the browser shows it to this page only after the first press */
const kindOfSeat = (seat: Lobby['seats'][number]): PadKind => (realPad(seat) ? kindOf(seat.padId ?? real().find((p) => p.index === seat.pad)?.id) : 'phone');

/** Nothing is pressed */
const isFree = (pad: Pad): boolean => !pad.buttons.some((b) => b.pressed || b.value > 0.3);

export class Devices {
  private readonly keys = new KeyWatch();
  private readonly watches = new Map<string, PadWatch>();
  /** Buttons that were held when the fight went on: they count again after they were let go */
  private readonly hushed = new Set<string>();
  /** Not at rest yet, and for how long nothing was pressed */
  private readonly busy = new Map<string, number>();
  /** Controllers that this page reads as they are now, those that come as messages as they were in this picture: a tap on them is there for one look only. look: this is that one. */
  private readonly found: (look?: boolean) => Found[];
  private readonly looked = new Map<string, Pad>();
  private readonly taps = new Map<string, Taps>();
  private readonly looks = new Map<string, Look>();
  private readonly down = new Set<string>();
  private readonly mouse = new Mouse(press, release);
  /** What the person at the keyboard does with the pointer there. null: nothing can be said. */
  aims: (pointer: Point) => { lookX: number; lookY: number; mark: Point | null } | null = () => null;
  /** Something was pressed on any of them since the last picture */
  touched = false;
  /** Phones that are controllers, by device */
  private readonly phones = new Map<string, Phone>();

  /** What was pressed for the page */
  private readonly forPage: { device: string; what: Spare }[] = [];
  private readonly asides = new Map<string, Aside>();
  /** What the page waits for now, it says so itself */
  readonly waits: Waits = { answer: false, drop: false };

  /** page: it has a few buttons and the arrows for itself (spared(), see aside.ts), and nobody fights with them */
  constructor(private readonly lobby: Lobby | null, private readonly page = false) {
    listenToKeys();
    listenToMouse(this.mouse);
    if (!lobby) { this.found = ofPage; return; }
    const controllers = pads(lobby), onPhone = (device: string): boolean => lobby.seats.some((s) => `seat-${s.person}` === device && s.pad === null && !realPad(s));
    lobby.on('pad', ({ person, buttons, axes }) => {
      // A real controller that only the lobby can read, as in Firefox: it says itself when it is unplugged
      if (!onPhone(`seat-${person}`)) return;
      const device = `seat-${person}`, phone = this.phones.get(device) ?? new Phone();
      this.phones.set(device, phone);
      phone.heard(JSON.stringify([buttons, axes]));
    });
    lobby.on('group', () => { for (const device of this.phones.keys()) if (!onPhone(device)) this.phones.delete(device); });
    this.found = (look = false) => lobby.seats.flatMap((seat) => {
      const device = `seat-${seat.person}`, known = look || seat.pad !== null ? undefined : this.looked.get(device), pad = known ?? controllers.of(seat.person);
      if (look && pad) this.looked.set(device, pad);
      return pad?.connected ? [{ device, pad, kind: kindOfSeat(seat) }] : [];
    });
  }

  has(device: string): boolean { return isLayout(device) || device === TOUCH || this.found().some((f) => f.device === device); }
  /** A phone that has said nothing for a moment. gone: for so long that the others should wait. */
  still(device: string): boolean { return !!this.phones.get(device)?.still; }
  gone(device: string): boolean { return !!this.phones.get(device)?.gone; }
  kind(device: string): DeviceKind {
    if (device === KEYBOARD && this.mouse.on) return 'mouse';
    if (isLayout(device) || device === TOUCH) return device as DeviceKind;
    // A phone says nothing before it is touched for the first time
    const seat = this.lobby?.seats.find((s) => `seat-${s.person}` === device);
    return seat ? kindOfSeat(seat) : this.found().find((f) => f.device === device)?.kind ?? 'pad';
  }

  /** Whether somebody aims with the mouse. plays: one person fights with the keyboard now, so they may. For every picture. */
  pointing(plays: boolean): boolean { this.mouse.play(plays); return plays && this.mouse.on; }

  /** A menu opens that nobody has asked for: what is pressed belongs to the fight, until a device has rested. besides: the one that wanted it. */
  rest(besides?: string): void { for (const d of [KEYBOARD, ...this.found().map((f) => f.device)]) if (d !== besides) this.busy.set(d, 0); }
  /** Whether the yes of this device is still held down */
  saysYes(device: string): boolean { return device === KEYBOARD ? keyHeld('Enter', 'NumpadEnter', 'Space') : !!this.watches.get(device)?.ok; }
  /** Somebody wants to see who is who */
  names(): boolean { return keyHeld('Tab') || this.found().some((f) => this.watches.get(f.device)?.upper); }
  /** For tests */
  rested(): void { this.busy.clear(); }

  /** Every device there is, for somebody who may use any of them */
  all(): string[] { return [KEYBOARD, TOUCH, ...this.found().map((f) => f.device)]; }
  /** What was pressed for the page since the last question */
  spared(): { device: string; what: Spare }[] { return this.forPage.splice(0); }
  /** Without what the page has for itself */
  private forFight(device: string, pad: Pad): Pad { return this.page ? this.asideOf(device).forFight(pad) : pad; }
  private asideOf(device: string): Aside {
    const aside = this.asides.get(device) ?? new Aside();
    this.asides.set(device, aside);
    return aside;
  }

  /** For menus, once for every picture. The whole keyboard is one device here, however many play with it. */
  commands(seconds: number): Command[] {
    // While the lobby asks something the phones talk to the lobby
    if (!this.lobby?.paused) for (const phone of this.phones.values()) phone.pass(seconds);
    this.touched = false;
    const out: Command[] = [], tell = (device: string, held: boolean, pressed: readonly Pick<Command, 'what' | 'side'>[]): void => {
      if (pressed.length || (held && !this.down.has(device))) this.touched = true;
      if (held) this.down.add(device); else this.down.delete(device);
      const quiet = this.busy.get(device), busy = quiet !== undefined;
      out.push(...pressed.map((p) => ({ device, ...p, busy })));
      if (!busy) return;
      const rested = held || pressed.length ? 0 : quiet + seconds;
      if (rested >= REST) this.busy.delete(device); else this.busy.set(device, rested);
    };
    tell(KEYBOARD, keysHeld(), this.keys.next());
    for (const { device, pad, kind } of this.found(true)) {
      let watch = this.watches.get(device);
      if (!watch) this.watches.set(device, watch = new PadWatch());
      const pressed = watch.next(pad, kind, seconds);
      tell(device, watch.held, pressed.map((what) => ({ what })));
      if (this.page) this.forPage.push(...this.asideOf(device).next(pad, this.waits, seconds).map((what) => ({ device, what })));
      this.tapsOf(device).look(this.forFight(device, pad).buttons, seconds);
      let looks = this.looks.get(device);
      if (!looks) this.looks.set(device, looks = new Look());
      looks.next(this.page ? this.asideOf(device).forLook(pad, this.waits) : pad, seconds);
      if (isFree(pad)) this.hushed.delete(device);
    }
    return out;
  }

  /** For the fight. At most once for a picture. */
  read(device: string): Input {
    if (device === KEYBOARD) return this.withMouse(readKeyboard('keys', this.page ? ARROWS : []));
    if (isLayout(device)) return readKeyboard(device);
    if (device === TOUCH) return readFingers();
    const known = this.found().find((f) => f.device === device)?.pad, pad = known && this.forFight(device, known);
    if (!pad || this.still(device)) return emptyInput();
    if (!this.hushed.has(device)) return { ...readController({ ...pad, buttons: this.tapsOf(device).tell(pad.buttons) }), ...this.looks.get(device)?.get() };
    if (isFree(pad)) this.hushed.delete(device);
    return { ...readController(pad), strike: false, block: false, throw: false, take: false, roll: false, jump: false };
  }
  private withMouse(input: Input): Input {
    const { on, at } = this.mouse, aimed = on && at && this.aims(at);
    if (!aimed) return input;
    const { lookX, lookY, mark } = aimed;
    return { ...input, lookX, lookY, ...(mark && !input.moveX && !input.moveY ? { moveX: mark.x, moveY: mark.y } : {}) };
  }
  /** What is pressed now belongs to the menu that closes, not to the fight */
  hush(): void {
    hushKeys();
    letGo();
    for (const { device } of this.found()) this.hushed.add(device);
    for (const taps of this.taps.values()) taps.forget();
  }
  private tapsOf(device: string): Taps {
    const taps = this.taps.get(device) ?? new Taps();
    this.taps.set(device, taps);
    return taps;
  }
}
