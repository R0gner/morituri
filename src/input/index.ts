/** Who plays with what, and what they do. */
import { pads, type Lobby, type Pad } from 'couchgames-sdk';
import type { Input } from '../sim';
import { readController } from './controller';
import { listenToKeys, readKeyboard } from './keyboard';

export interface Devices {
  /** What everybody does now, by the id of the person. At most once for a picture. */
  read(): Map<string, Input>;
}

/** The lobby says who has what. A phone as a controller looks the same as a real one. */
export function devicesOfLobby(lobby: Lobby): Devices {
  const controllers = pads(lobby);
  listenToKeys();
  return {
    read() {
      const out = new Map<string, Input>();
      for (const { person, input } of lobby.seats) {
        if (input === 'keyboard') out.set(person, readKeyboard());
        const pad = controllers.of(person);
        if (pad) out.set(person, readController(pad));
      }
      return out;
    },
  };
}

export const KEYBOARD = 'keyboard';
export const padId = (index: number): string => `pad-${index}`;

/** Without a lobby: the person at the keyboard is 'keyboard', the one with controller 0 is 'pad-0'. */
export function devicesOfPage(): Devices {
  listenToKeys();
  return {
    read() {
      const out = new Map<string, Input>([[KEYBOARD, readKeyboard()]]);
      for (const pad of connectedPads()) out.set(padId(pad.index), readController(pad as Pad));
      return out;
    },
  };
}
export const connectedPads = (): Gamepad[] => Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p?.connected);
