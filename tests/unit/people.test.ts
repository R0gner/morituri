/** Bots fill up with colours that nobody takes for the one of somebody else. */
import { expect, test } from 'vitest';
import { apart, COLORS, withBots } from '../../src/people';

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
