/**
 * All devices, by an id: 'keys', 'keys-left', 'keys-right', 'touch', 'pad-0' (a controller of this page), 'seat-<person>' (a controller
 * the lobby has given to somebody, real or a phone). Who has which one is not known here.
 */
import { asStandard, pads, type Lobby, type Pad } from 'couchgames-sdk';
import { emptyInput, type Input } from '../sim';
import { kindOf, readController, type PadKind } from './controller';
import { Phone } from './phones';
import { hushKeys, isLayout, keyHeld, keysHeld, listenToKeys, readKeyboard, type KeyLayout } from './keyboard';
import { KeyWatch, PadWatch, type Command, type What } from './menu';
import { letGo, readFingers } from './touch';

export { isWay, type Command, type What } from './menu';
export { LAYOUTS, type KeyLayout } from './keyboard';
export { fingers, letGo } from './touch';

/** Seconds. Whoever fights presses roll all the time, which is OK in a menu: a device counts there only after nobody has touched it for so long. */
const REST = 0.5;

/** How its buttons are drawn and named */
export type DeviceKind = KeyLayout | 'touch' | PadKind;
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
const kindOfSeat = ({ pad, padId }: Lobby['seats'][number]): PadKind => (typeof pad === 'number' ? kindOf(padId ?? real().find((p) => p.index === pad)?.id) : 'phone');

export class Devices {
  private readonly keys = new KeyWatch();
  private readonly watches = new Map<string, PadWatch>();
  /** Buttons that were held when the fight went on: they count again after they were let go */
  private readonly hushed = new Set<string>();
  /** Not at rest yet, and for how long nothing was pressed */
  private readonly busy = new Map<string, number>();
  private readonly found: () => Found[];
  private readonly down = new Set<string>();
  /** Something was pressed on any of them since the last picture */
  touched = false;
  /** Phones that are controllers, by device */
  private readonly phones = new Map<string, Phone>();

  constructor(private readonly lobby: Lobby | null) {
    listenToKeys();
    if (!lobby) { this.found = ofPage; return; }
    const controllers = pads(lobby);
    lobby.on('pad', ({ person, buttons, axes }) => {
      const device = `seat-${person}`, phone = this.phones.get(device) ?? new Phone();
      this.phones.set(device, phone);
      phone.heard(JSON.stringify([buttons, axes]));
    });
    lobby.on('group', ({ seats }) => { for (const device of this.phones.keys()) if (!seats.some((s) => s.pad === null && `seat-${s.person}` === device)) this.phones.delete(device); });
    this.found = () => lobby.seats.flatMap((seat) => {
      const pad = controllers.of(seat.person);
      if (!pad?.connected) return [];
      return [{ device: `seat-${seat.person}`, pad, kind: kindOfSeat(seat) }];
    });
  }

  has(device: string): boolean { return isLayout(device) || device === TOUCH || this.found().some((f) => f.device === device); }
  /** A phone that has said nothing for a moment. gone: for so long that the others should wait. */
  still(device: string): boolean { return !!this.phones.get(device)?.still; }
  gone(device: string): boolean { return !!this.phones.get(device)?.gone; }
  kind(device: string): DeviceKind {
    if (isLayout(device) || device === TOUCH) return device as DeviceKind;
    // A phone says nothing before it is touched for the first time
    const seat = this.lobby?.seats.find((s) => `seat-${s.person}` === device);
    return seat ? kindOfSeat(seat) : this.found().find((f) => f.device === device)?.kind ?? 'pad';
  }

  /** A menu opens that nobody has asked for: what is pressed belongs to the fight, until a device has rested. besides: the one that wanted it. */
  rest(besides?: string): void { for (const d of [KEYBOARD, ...this.found().map((f) => f.device)]) if (d !== besides) this.busy.set(d, 0); }
  /** Whether the yes of this device is still held down */
  saysYes(device: string): boolean { return device === KEYBOARD ? keyHeld('Enter', 'NumpadEnter', 'Space') : !!this.watches.get(device)?.ok; }
  /** Somebody wants to see who is who */
  names(): boolean { return keyHeld('Tab') || this.found().some((f) => this.watches.get(f.device)?.upper); }
  /** For tests */
  rested(): void { this.busy.clear(); }

  /** For menus, once for every picture. The whole keyboard is one device here, however many play with it. */
  commands(seconds: number): Command[] {
    // While the lobby asks something the phones talk to the lobby
    if (!this.lobby?.paused) for (const phone of this.phones.values()) phone.pass(seconds);
    this.touched = false;
    const out: Command[] = [], tell = (device: string, held: boolean, pressed: readonly What[]): void => {
      if (pressed.length || (held && !this.down.has(device))) this.touched = true;
      if (held) this.down.add(device); else this.down.delete(device);
      const quiet = this.busy.get(device), busy = quiet !== undefined;
      out.push(...pressed.map((what) => ({ device, what, busy })));
      if (!busy) return;
      const rested = held || pressed.length ? 0 : quiet + seconds;
      if (rested >= REST) this.busy.delete(device); else this.busy.set(device, rested);
    };
    tell(KEYBOARD, keysHeld(), this.keys.next());
    for (const { device, pad, kind } of this.found()) {
      let watch = this.watches.get(device);
      if (!watch) this.watches.set(device, watch = new PadWatch());
      const pressed = watch.next(pad, kind === 'nintendo', seconds);
      tell(device, watch.held, pressed);
    }
    return out;
  }

  /** For the fight. At most once for a picture. */
  read(device: string): Input {
    if (isLayout(device)) return readKeyboard(device);
    if (device === TOUCH) return readFingers();
    const pad = this.found().find((f) => f.device === device)?.pad;
    if (!pad || this.still(device)) return emptyInput();
    const input = readController(pad);
    if (!this.hushed.has(device)) return input;
    if (!pad.buttons.some((b) => b.pressed || b.value > 0.3)) this.hushed.delete(device);
    return { ...input, hand: [false, false], throw: [false, false], roll: false, jump: false };
  }
  /** What is pressed now belongs to the menu that closes, not to the fight */
  hush(): void {
    hushKeys();
    letGo();
    for (const { device } of this.found()) this.hushed.add(device);
  }
}
