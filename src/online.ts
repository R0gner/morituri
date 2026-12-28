/** What is computed once for everybody online, as couchgames-sdk/net wants it: the same on the server and in the page that does it instead. */
import type { Rules } from 'couchgames-sdk/net';
import { Room } from './net/room';
import { freeColor, withBots } from './people';

export const rules: Rules = {
  make: (out) => new Room(out, { seed: () => 1 + Math.floor(Math.random() * 0x7ffffffe), fill: withBots, color: freeColor }),
  step: 1000 / 60,
  // Eight who play, eight who watch, and the places of pages that are gone and not forgotten yet
  places: 24,
  state: 200_000,
};
