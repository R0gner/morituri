/** Several rounds: who has how many, which arena is next, when it is over. */
import { arenaOf } from './arenas';
import { createRng, seedOf, shuffled } from './rng';
import type { Match, MatchOptions, World } from './types';
import { createWorld } from './world';

export function createMatch(options: MatchOptions): Match {
  const match: Match = { options, people: options.people.slice(), round: 0, wins: {}, left: [], arena: '', winner: null, rng: createRng(options.seed) };
  nextArena(match);
  return match;
}

/** None twice before all have been there, and never the same one twice in a row */
function nextArena(match: Match): void {
  if (!match.left.length) {
    match.left = shuffled(match.rng, match.options.arenas);
    if (match.left.length > 1 && match.left[0] === match.arena) match.left.push(match.left.shift()!);
  }
  match.arena = match.left.shift()!;
}

/** The world of the round that comes now */
export function startRound(match: Match): World {
  const people = playing(match);
  return createWorld({ arena: arenaOf(match.arena, people.length, match.shape), people, seed: seedOf(match.rng) });
}

/** After a round, once world.phase is 'over'. Then either match.winner is there, or startRound() may be called again. */
export function endRound(match: Match, world: World): void {
  const winner = world.fighters[world.winner]?.person;
  if (winner) match.wins[winner] = (match.wins[winner] ?? 0) + 1;
  match.round++;
  match.winner = winnerOf(match);
  if (!match.winner) nextArena(match);
}

/** Whether the match is won with this round, which is over but not counted yet */
export function wonBy(match: Match, world: World): boolean {
  const winner = world.fighters[world.winner]?.person;
  return !!winner && !!winnerOf({ ...match, round: match.round + 1, wins: { ...match.wins, [winner]: (match.wins[winner] ?? 0) + 1 } });
}

const leaders = (match: Match): string[] => {
  const most = Math.max(...match.people.map((p) => match.wins[p] ?? 0));
  return match.people.filter((p) => (match.wins[p] ?? 0) === most);
};
/** In a decider only those who are level play */
const decides = (match: Match): boolean => match.options.goal.kind === 'fixed' && match.round >= match.options.goal.rounds;
function playing(match: Match): string[] {
  const first = leaders(match);
  return decides(match) && first.length > 1 ? first : match.people;
}
function winnerOf(match: Match): string | null {
  const first = leaders(match), { kind, rounds } = match.options.goal;
  const enough = kind === 'fixed' ? match.round >= rounds : (match.wins[first[0] ?? ''] ?? 0) >= rounds;
  return enough && first.length === 1 ? first[0]! : null;
}
