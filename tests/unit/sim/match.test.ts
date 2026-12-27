import { expect, test } from 'vitest';
import { createMatch, endRound, startRound, type Match, type MatchOptions } from '../../../src/sim';

const options = (more: Partial<MatchOptions> = {}): MatchOptions => ({ people: ['a', 'b', 'c'], goal: { kind: 'first', rounds: 2 }, arenas: ['sands'], seed: 1, ...more });
function round(match: Match, winner: string | null): void {
  const world = startRound(match);
  world.phase = 'over';
  world.winner = world.fighters.findIndex((f) => f.person === winner);
  endRound(match, world);
}

test('whoever has enough rounds first has won, a round without a winner counts for nobody', () => {
  const match = createMatch(options());
  for (const w of ['a', 'b', null, 'b']) { expect(match.winner).toBe(null); round(match, w); }
  expect(match.winner).toBe('b');
  expect(match.wins).toEqual({ a: 1, b: 2 });
});

test('a fixed number of rounds, and one more between those who are level', () => {
  const match = createMatch(options({ goal: { kind: 'fixed', rounds: 2 } }));
  round(match, 'a');
  round(match, 'c');
  expect(match.winner).toBe(null);
  expect(startRound(match).fighters.map((f) => f.person)).toEqual(['a', 'c']);
  round(match, 'c');
  expect(match.winner).toBe('c');
});
