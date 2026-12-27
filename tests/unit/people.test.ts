/** Bots fill up with colours that nobody takes for the one of somebody else. And who is missing. */
import { expect, test } from 'vitest';
import type { Lobby } from '../../src/lobby';
import { apart, COLORS, LobbyRoster, withBots } from '../../src/people';

/** Those of the lobby, and ours */
const LOBBY = ['#d8372f', '#2463d6', '#16834a', '#8a3fd1', '#c2560a', '#0b7f8f', '#cf2f86', '#7b4a2b'];

test.each([['the lobby', LOBBY], ['this page', COLORS]])('whoever is there with the colours of %s, no bot looks like anybody', (_, colors) => {
  let least = Infinity;
  for (let who = 0; who < 256; who++) {
    const people = colors.filter((_c, i) => who & (1 << i)).map((color, i) => ({ id: `p${i}`, name: `p${i}`, color, bot: false })), all = withBots(people, 8 - people.length);
    expect(all).toHaveLength(8);
    expect(new Set(all.map((p) => p.name)).size).toBe(8);
    for (const bot of all.filter((p) => p.bot)) for (const other of all) if (other !== bot) least = Math.min(least, apart(bot.color, other.color));
  }
  expect(least).toBeGreaterThan(0.125);
});

test('a real controller is gone when this page does not see it any more, whatever the phone of its owner says', () => {
  const ada = { id: 'ada', name: 'Ada', color: '#d8372f', here: true }, seat = { person: 'ada', input: 'controller', pad: 0 }, plugged = new Set<string>();
  const lobby = { group: { people: [ada] }, seats: [seat], on: () => () => undefined } as unknown as Lobby;
  const roster = new LobbyRoster(lobby, { has: (d) => plugged.has(d), gone: () => false }), missing = (): number => roster.missing().length;
  // The browser does not show it before something is pressed
  expect(missing()).toBe(0);
  plugged.add('seat-ada');
  expect(missing()).toBe(0);
  ada.here = false;
  expect(missing()).toBe(0);
  ada.here = true;
  plugged.clear();
  expect(missing()).toBe(1);
  roster.without('ada');
  expect(roster.returns()).toBe(false);
  plugged.add('seat-ada');
  expect(roster.returns()).toBe(true);
  // They go on with their phone instead
  plugged.clear();
  Object.assign(seat, { pad: null });
  expect(missing()).toBe(0);
});
