/** A stage may come from the page of somebody else. Whatever the rules could not go on with has to be found here: it throws. */
import { ARENAS, isShape } from '../sim';
import { copyStage } from './copy';
import { isObject, isWhole, peopleOf, wishOf } from './messages';
import { HURRY, isPacked, tick, type Stage } from './stage';

export const arenas: readonly string[] = ARENAS.map((a) => a.id);
const MOST = { deep: 12, long: 500, text: 300, over: 100_000 };

export function sure(fine: unknown, what: string): asserts fine { if (!fine) throw new Error(`Not a state: ${what}`); }
/** Numbers are numbers, and nothing is so large that somebody would wait for it */
function plain(v: unknown, deep = 0): void {
  switch (typeof v) {
    case 'number': sure(Number.isFinite(v), 'a number'); return;
    case 'string': sure(v.length <= MOST.text, 'a text'); return;
    case 'object': {
      if (!v) return;
      const all = Object.values(v);
      sure(deep < MOST.deep && all.length <= MOST.long, 'its size');
      for (const one of all) plain(one, deep + 1);
      return;
    }
    default: return;
  }
}
export function checkStage(stage: Stage): Stage {
  sure(isObject(stage), 'the stage');
  const { match, world, people, inRound, away, inputs, brains, grade, rest, over, round } = stage;
  plain(stage);
  sure(isWhole(stage.tick, 0, Number.MAX_SAFE_INTEGER) && isWhole(round, 0, Number.MAX_SAFE_INTEGER) && isWhole(over, 0, MOST.over), 'the time');
  sure(typeof rest === 'number' && rest >= 0 && rest <= HURRY + 1, 'the rest');
  sure(peopleOf(people) && peopleOf(inRound) && Array.isArray(away) && isObject(brains), 'the people');
  sure(isObject(inputs) && Object.values(inputs).every(isPacked), 'the inputs');
  sure(!match === !world, 'the match');
  if (!match || !world) return stage;
  sure(wishOf({ goal: match.options.goal, arenas: match.options.arenas, fill: 0, grade }, arenas) && arenas.includes(match.arena), 'what is played');
  sure([match.shape, world.arena.shape].every((s) => s === undefined || isShape(s)), 'the shape of the arena');
  // All who are in the round fight. In a decider only those who are level, in the same order.
  const { goal } = match.options, decides = goal.kind === 'fixed' && match.round >= goal.rounds;
  let next = 0;
  const follows = (person: string): boolean => { while (next < inRound.length && inRound[next]!.id !== person) next++; return next++ < inRound.length; };
  sure(world.fighters.length > 0 && (decides || world.fighters.length === inRound.length) && world.fighters.every((f, i) => f.id === i && follows(f.person)), 'the fighters');
  // The rules themselves know best
  const other = copyStage(stage);
  for (let i = 0; i < 3; i++) tick(other, {});
  return stage;
}
