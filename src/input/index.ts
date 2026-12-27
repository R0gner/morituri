/**
 * All devices, by an id: 'keys', 'keys-left', 'keys-right', 'touch', 'pad-0' (a controller of this page), 'seat-<person>' (a controller
 * the lobby has given to somebody, real or a phone). Who has which one is not known here.
 */
import { pads, type Lobby, type Pad } from 'couchgames-sdk';
import { emptyInput, type Input } from '../sim';
import { kindOfPad, readController, type PadKind } from './controller';
import { hushKeys, isLayout, listenToKeys, readKeyboard, type KeyLayout } from './keyboard';
import { KeyWatch, PadWatch, type Command } from './menu';
import { letGo, readFingers } from './touch';

export { isWay, type Command, type What } from './menu';
export { LAYOUTS, type KeyLayout } from './keyboard';
export { fingers, letGo } from './touch';

/** How its buttons are drawn and named */
export type DeviceKind = KeyLayout | 'touch' | PadKind;
export const KEYBOARD = 'keys', TOUCH = 'touch';

interface Found { device: string; pad: Pad; kind: PadKind }

const real = (): Gamepad[] => {
  // Safari refuses with an error if the frame may not have controllers
  try { return Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p?.connected); } catch { return []; }
};
const ofPage = (): Found[] => real().map((pad) => ({ device: `pad-${pad.index}`, pad: pad as Pad, kind: kindOfPad(pad.id) }));

export class Devices {
  private readonly keys = new KeyWatch();
  private readonly watches = new Map<string, PadWatch>();
  /** Buttons that were held when the fight went on: they count again after they were let go */
  private readonly hushed = new Set<string>();
  private readonly found: () => Found[];

  constructor(lobby: Lobby | null) {
    listenToKeys();
    if (!lobby) { this.found = ofPage; return; }
    const controllers = pads(lobby);
    this.found = () => lobby.seats.flatMap((seat) => {
      const pad = controllers.of(seat.person);
      if (!pad?.connected) return [];
      const kind = typeof seat.pad === 'number' ? kindOfPad(real().find((p) => p.index === seat.pad)?.id ?? '') : 'phone';
      return [{ device: `seat-${seat.person}`, pad, kind }];
    });
  }

  has(device: string): boolean { return isLayout(device) || device === TOUCH || this.found().some((f) => f.device === device); }
  kind(device: string): DeviceKind {
    if (isLayout(device) || device === TOUCH) return device as DeviceKind;
    return this.found().find((f) => f.device === device)?.kind ?? 'pad';
  }

  /** For menus, once for every picture. The whole keyboard is one device here, however many play with it. */
  commands(seconds: number): Command[] {
    const out: Command[] = this.keys.next().map((what) => ({ device: KEYBOARD, what }));
    for (const { device, pad, kind } of this.found()) {
      let watch = this.watches.get(device);
      if (!watch) this.watches.set(device, watch = new PadWatch());
      out.push(...watch.next(pad, kind === 'nintendo', seconds).map((what) => ({ device, what })));
    }
    return out;
  }

  /** For the fight. At most once for a picture. */
  read(device: string): Input {
    if (isLayout(device)) return readKeyboard(device);
    if (device === TOUCH) return readFingers();
    const pad = this.found().find((f) => f.device === device)?.pad;
    if (!pad) return emptyInput();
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
