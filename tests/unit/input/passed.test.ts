/** In Firefox the lobby reads the controllers, and the game gets their buttons as messages: everything is as with one that the game reads itself */
import type { Lobby } from 'couchgames-sdk';
import { beforeAll, expect, test, vi } from 'vitest';
import { Devices } from '../../../src/input';
import { LobbyRoster } from '../../../src/people';

const PRO = '057e-2009-Pro Controller', down = new Set<number>(), buttons = () => Array.from({ length: 17 }, (_, i) => Number(down.has(i)));
beforeAll(() => {
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('navigator', { getGamepads: () => [{ id: PRO, index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: buttons().map((value) => ({ value, pressed: value > 0 })) }] });
});

/** Ada's controller has a number, Ben's comes as messages, and Cem has a phone */
function three() {
  const on: Record<string, ((m: object) => void)[]> = {}, seat = (person: string, pad: number | null, padId?: string) => ({ person, input: 'controller', pad, ...(padId ? { padId } : {}) });
  const lobby = { paused: false, seats: [seat('ada', 0, PRO), seat('ben', null, PRO), seat('cem', null)], group: { people: ['ada', 'ben', 'cem'].map((id) => ({ id, name: id, color: '#d8372f', here: true })) }, on: (t: string, f: never) => { (on[t] ??= []).push(f); return () => undefined; } };
  const devices = new Devices(lobby as unknown as Lobby), roster = new LobbyRoster(lobby as unknown as Lobby, devices);
  const say = (person: string, gone = false): void => { for (const f of on.pad!) f({ person, buttons: gone ? [] : buttons(), axes: gone ? [] : [0, 0, 0, 0] }); };
  const press = (...held: number[]): void => { down.clear(); held.forEach((b) => down.add(b)); say('ben'); say('cem'); };
  return { lobby, devices, roster, say, press };
}

test('its signs, its menus and the fight', () => {
  const { devices, press } = three();
  expect(['ada', 'ben', 'cem'].map((id) => devices.kind(`seat-${id}`))).toEqual(['nintendo', 'nintendo', 'phone']);
  press();
  devices.commands(0.02);
  for (let b = 0; b < 16; b++) {
    press(b);
    const all = devices.commands(0.02), of = (id: string) => all.filter((c) => c.device === `seat-${id}`).map(({ what }) => what);
    expect(of('ben'), `button ${b} in a menu`).toEqual(of('ada'));
    expect(devices.read('seat-ben'), `button ${b} in the fight`).toEqual(devices.read('seat-ada'));
    press();
    devices.commands(0.02);
  }
});

test('it is there until it is unplugged, whatever the phone of its owner does', () => {
  const { lobby, devices, roster, say, press } = three(), missing = () => { devices.commands(0.02); return roster.missing().map((p) => p.id); };
  press();
  expect(missing()).toEqual([]);
  for (const p of lobby.group.people) p.here = false;
  expect(missing()).toEqual(['cem']);
  // A phone that has become silent is given up, a controller is not
  for (let i = 0; i < 8; i++) { say('ben'); devices.commands(0.05); }
  for (let i = 0; i < 100; i++) devices.commands(0.05);
  expect([devices.still('seat-ben'), devices.gone('seat-ben')]).toEqual([false, false]);
  say('ben', true);
  expect(missing()).toEqual(['ben', 'cem']);
  say('ben');
  expect(missing()).toEqual(['cem']);
});
