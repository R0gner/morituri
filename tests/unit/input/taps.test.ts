/** Every tap on a phone reaches the rules, however many pictures the screen has. With the pads() of the SDK, as in the game. */
import type { Lobby } from 'couchgames-sdk';
import { beforeAll, expect, test, vi } from 'vitest';
import { Game } from '../../../src/game';
import { Devices } from '../../../src/input';
import type { Person } from '../../../src/sim';

beforeAll(() => { vi.stubGlobal('addEventListener', () => undefined); });

const HAND = 7, people: Person[] = ['a', 'b'].map((id) => ({ id, name: id, color: '#ffffff', bot: false }));
function phone() {
  const heard: ((m: { person: string; buttons: number[]; axes: number[] }) => void)[] = [];
  const lobby = { paused: false, seats: [{ person: 'a', input: 'controller', pad: null }], group: { people: [{ id: 'a', here: true }] }, on: (t: string, f: never) => { if (t === 'pad') heard.push(f); } };
  const devices = new Devices(lobby as unknown as Lobby);
  const say = (on: boolean): void => { for (const f of heard) f({ person: 'a', buttons: Array.from({ length: 17 }, (_, i) => Number(on && i === HAND)), axes: [0, 0, 0, 0] }); };
  const game = new Game({ parts: [], read: () => new Map([['a', devices.read('seat-a')]]) });
  game.start({ goal: { kind: 'first', rounds: 2 }, arenas: ['sands'], seed: 1 }, people);
  let held = false, strikes = 0;
  const picture = (rate: number): void => {
    // As the group of the lobby makes the game ask in between
    devices.has('seat-a');
    devices.commands(1 / rate);
    game.picture(1 / rate);
    const now = game.world!.fighters.find((f) => f.person === 'a')!.before.hand[1];
    if (now && !held) strikes++;
    held = now;
  };
  return { devices, say, picture, strikes: () => strikes };
}

test.each([[30, 4], [60, 4], [120, 4], [120, 5], [144, 10], [240, 16]])('20 taps in bursts are 20 strikes with %i pictures in a second, one in %i', (rate, every) => {
  const { say, picture, strikes } = phone();
  for (let i = 0; i < 5; i++) picture(rate);
  for (let i = 0; i < 20 * every; i++) {
    if (i % every === 0) { say(true); say(false); }
    picture(rate);
  }
  for (let i = 0; i < 20; i++) picture(rate);
  expect(strikes()).toBe(20);
});

test('a button that is held stays held, and is let go once', () => {
  const { say, picture, strikes } = phone();
  picture(120);
  say(true);
  for (let i = 0; i < 100; i++) picture(120);
  say(false);
  for (let i = 0; i < 100; i++) picture(120);
  expect(strikes()).toBe(1);
});

test('what was tapped for a menu does not strike when it closes', () => {
  const { devices, say, picture, strikes } = phone();
  picture(60);
  say(true); say(false);
  devices.commands(1 / 60);
  devices.hush();
  for (let i = 0; i < 20; i++) picture(60);
  expect(strikes()).toBe(0);
  say(true); say(false);
  for (let i = 0; i < 20; i++) picture(60);
  expect(strikes()).toBe(1);
});
