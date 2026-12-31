/**
 * Somebody who hides behind a shield all the time and only strikes back, for the measurements: that must not be the best way to play.
 * They always look at the other one, walk up to them behind the shield, and strike when the other one has just struck, 0.2 s after they see it.
 */
import { emptyInput, isOpen, numbers, strikeOf, wrapDelta, type Input, type World } from '../src/sim';

const REACTS = 0.2;
/** Seconds from the end of the other's active time in which it is still worth it */
const CHANCE = 0.45;
export interface Turtle { since: number; strikes: boolean }
export const createTurtle = (): Turtle => ({ since: Infinity, strikes: false });

/** Once for every step, as botInput() */
export function turtleInput(world: World, who: number, me: Turtle): Input {
  const input = emptyInput(), f = world.fighters[who]!, foe = world.fighters.find((o) => o !== f && o.state !== 'dead');
  if (world.phase !== 'fight' || f.state === 'dead' || !foe) return input;
  const [x, y] = wrapDelta(world, foe.x - f.x, foe.y - f.y), far = Math.hypot(x, y) || 1, reach = strikeOf(f.holds[1] ?? f.holds[0]).reach + numbers.RADIUS;
  me.since += numbers.STEP;
  // It was stopped or has missed: now they cannot do anything for a moment
  if (world.events.some((e) => e.type === 'block' && e.who === who) || (foe.phase === 'recover' && foe.state === 'strike' && foe.time < strikeOf(foe.holds[foe.hand]).windup + strikeOf(foe.holds[foe.hand]).active + numbers.STEP * 1.5)) { me.since = 0; me.strikes = false; }
  const out = !isOpen(world, f, 0.6), [mx, my] = out ? [world.arena.width / 2 - f.x, world.arena.height / 2 - f.y] : [x, y], much = Math.hypot(mx, my) || 1, goes = out || far > reach - 0.3 ? 1 : 0;
  Object.assign(input, { lookX: x / far, lookY: y / far, moveX: (mx / much) * goes, moveY: (my / much) * goes, block: true });
  if (me.since < REACTS || me.since > CHANCE || me.strikes) return input;
  input.block = false;
  if (far > reach) return input;
  input.strike = !f.before.strike;
  if (f.state === 'strike') me.strikes = true;
  return input;
}
