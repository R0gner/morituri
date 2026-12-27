/**
 * Whoever has no person. Simple ones: they walk to a weapon, keep its reach, strike, throw, roll away from what flies and
 * jump on whoever lies there. Good ones, with delays like those of a person, are issue #10.
 */
import { lies } from './blows';
import { HANDS, strikeOf } from './fighter';
import { FLIGHT, JUMP, PICKUP_REACH, RADIUS, ROLL, STEPS_PER_SECOND } from './numbers';
import { between, createRng, pick, random } from './rng';
import { firstWall, sees, turnTo, wrapDelta } from './space';
import type { Brain, Fighter, Grade, HandSide, Input, Thing, World } from './types';
import { WEAPONS } from './weapons';
import { emptyInput } from './world';

/** strike: how likely in every step in reach. dodge: how often they see what flies. ahead: so many seconds before it comes. */
const GRADES: Readonly<Record<Grade, { strike: number; dodge: number; ahead: number; guard: number }>> = {
  easy: { strike: 0.05, dodge: 0.3, ahead: 0.16, guard: 0.02 },
  middle: { strike: 0.1, dodge: 0.55, ahead: 0.2, guard: 0.05 },
  hard: { strike: 0.2, dodge: 0.8, ahead: 0.24, guard: 0.12 },
};

export const createBrain = (grade: Grade, seed: number): Brain =>
  ({ grade, rng: createRng(seed), foe: -1, until: 0, side: 0, bold: false, throws: false, seen: -1, dodge: false });

type Way = [number, number];
const length = ([x, y]: Way): number => Math.hypot(x, y);
type Place = { x: number; y: number };

/** The short way, also through an edge. If a wall is in it, the one that stays inside. */
function wayTo(world: World, a: Place, b: Place): Way {
  return sees(world.arena, a, b) ? wrapDelta(world, b.x - a.x, b.y - a.y) : [b.x - a.x, b.y - a.y];
}

/** Once for every step. May change the brain, never the world. */
export function botInput(world: World, who: number, brain: Brain): Input {
  const f = world.fighters[who]!, input = emptyInput();
  if (world.phase !== 'fight') return input;
  if (world.step >= brain.until) think(world, f, brain);
  const foe = world.fighters[brain.foe];
  if (!foe) return input;
  switch (f.state) {
    case 'dead': return fromAbove(world, f, foe, input);
    case 'pin': return sitting(world, f, input);
    case 'down': case 'pinned': case 'getup': case 'jump': case 'rising': return input;
    default: break;
  }
  const coming = whatComes(world, f, brain);
  if (coming) return answer(f, coming, brain, input);
  const { x, y } = goal(world, f, foe, brain, input);
  walk(world, f, input, x, y);
  return input;
}

/** Mostly the nearest one, not always */
function think(world: World, f: Fighter, brain: Brain): void {
  const { rng } = brain, others = world.fighters.filter((o) => o !== f && o.state !== 'dead');
  const far = (o: Fighter): number => length(wrapDelta(world, o.x - f.x, o.y - f.y));
  others.sort((a, b) => far(a) - far(b) || a.id - b.id);
  brain.foe = (random(rng) < 0.75 ? others[0] : others.length ? pick(rng, others) : undefined)?.id ?? -1;
  brain.until = world.step + Math.round(between(rng, 0.5, 1.5) * STEPS_PER_SECOND);
  brain.side = between(rng, -1, 1);
  brain.bold = random(rng) < 0.4;
  brain.throws = random(rng) < 0.15;
}

function fromAbove(world: World, f: Fighter, foe: Fighter, input: Input): Input {
  if (!f.mark) return input;
  const way = wrapDelta(world, foe.x + foe.vx * 0.6 - f.mark.x, foe.y + foe.vy * 0.6 - f.mark.y), far = length(way);
  if (far > 0.3) { input.moveX = way[0] / far; input.moveY = way[1] / far; }
  input.hand[0] = far < 1 && !f.mark.again && !f.before.hand[0];
  return input;
}
/** Goes on until somebody with a weapon comes */
function sitting(world: World, f: Fighter, input: Input): Input {
  const danger = world.fighters.some((o) => o !== f && o.id !== f.other && armed(o) && length(wrapDelta(world, o.x - f.x, o.y - f.y)) < 3);
  input.roll = danger && world.fighters[f.other]!.punches < 6;
  input.hand = [true, true];
  return input;
}

const blade = (f: Fighter, hand: HandSide): boolean => !!f.holds[hand] && !WEAPONS[f.holds[hand]!].shield;
const armed = (f: Fighter): boolean => f.state !== 'dead' && HANDS.some((hand) => blade(f, hand));

/** What will hit them in a moment, if they have seen it */
function whatComes(world: World, f: Fighter, brain: Brain): Thing | null {
  const { ahead, dodge } = GRADES[brain.grade];
  for (const t of world.things) {
    if (t.mode !== 'air' || t.falls || (t.owner === f.id && !t.crossed) || t.passed.includes(f.id)) continue;
    const [dx, dy] = wrapDelta(world, f.x - t.x, f.y - t.y), speed = Math.hypot(t.vx, t.vy), along = (dx * t.vx + dy * t.vy) / speed;
    if (along <= 0 || along / speed > ahead || Math.abs(dx * t.vy - dy * t.vx) / speed > RADIUS + FLIGHT.radius + 0.3) continue;
    if (brain.seen !== t.id * 10 + t.crossed) { brain.seen = t.id * 10 + t.crossed; brain.dodge = random(brain.rng) < dodge; }
    if (brain.dodge) return t;
  }
  return null;
}
/** Up with the shield, or roll out of its way */
function answer(f: Fighter, t: Thing, brain: Brain, input: Input): Input {
  const shield = HANDS.find((hand) => f.holds[hand] && !blade(f, hand)), across = Math.atan2(t.vy, t.vx) + (brain.side < 0 ? -1 : 1) * Math.PI / 2;
  input.lookX = -t.vx;
  input.lookY = -t.vy;
  if (shield !== undefined && Math.abs(turnTo(f.angle, Math.atan2(-t.vy, -t.vx))) < 1) { input.hand[shield] = true; return input; }
  input.moveX = Math.cos(across);
  input.moveY = Math.sin(across);
  input.roll = !f.before.roll;
  return input;
}

/** Where they want to go now. Presses what belongs to it. */
function goal(world: World, f: Fighter, foe: Fighter, brain: Brain, input: Input): Place {
  const way = wayTo(world, f, foe), far = length(way);
  input.lookX = way[0];
  input.lookY = way[1];
  const free = HANDS.find((hand) => !f.holds[hand]);
  if (free !== undefined && (!armed(f) || far > 4)) {
    const lying = nearest(world, f, armed(f) ? 3 : 99);
    if (lying) return fetch(world, f, lying, free, input);
    const box = armed(f) ? undefined : world.boxes.find((b) => b.opensIn < 2.5);
    if (box && far > 2) return towards(wayTo(world, f, box));
  }
  return attack(world, f, foe, way, brain, input);
}
/** The nearest weapon. A stone is better than nothing, a shield only for the other hand. */
function nearest(world: World, f: Fighter, most: number): Thing | null {
  let best: Thing | null = null, least = most;
  const holdsBlade = armed(f);
  for (const t of world.things) {
    const { hands, shield } = WEAPONS[t.kind];
    if (t.mode === 'air' || (holdsBlade && (hands === 2 || t.kind === 'stone'))) continue;
    const far = length(wayTo(world, f, t)) + (shield && !holdsBlade ? 3 : 0) + (t.kind === 'stone' ? 4 : 0);
    if (far < least) { best = t; least = far; }
  }
  return best;
}
function fetch(world: World, f: Fighter, t: Thing, hand: HandSide, input: Input): Place {
  const way = wayTo(world, f, t);
  if (length(way) < PICKUP_REACH - 0.1) input.hand[hand] = !f.before.hand[hand];
  return towards(way);
}
const towards = ([x, y]: Way): Place => ({ x, y });

/** How far somebody can strike now, to the middle of the other one */
const range = (f: Fighter): number => Math.max(...HANDS.map((hand) => strikeOf(f.holds[hand]).reach)) + RADIUS;

function attack(world: World, f: Fighter, foe: Fighter, way: Way, brain: Brain, input: Input): Place {
  const { rng, grade, side } = brain, { strike, guard } = GRADES[grade], far = length(way);
  const aims = Math.abs(turnTo(f.angle, Math.atan2(way[1], way[0]))) < 0.15, clear = sees(world.arena, f, foe);
  const hand = HANDS.find((h) => blade(f, h)), shield = HANDS.find((h) => f.holds[h] && !blade(f, h));
  if (lies(foe) && !armed(f)) {
    input.jump = foe.state === 'down' && far < JUMP.reach && !f.before.jump;
    return towards(way);
  }
  if (hand !== undefined && brain.throws && aims && clear && far > 3 && far < 9) {
    input.throw[hand] = !f.before.throw[hand];
    brain.throws = false;
  }
  const uses = hand ?? shield ?? 1, reach = strikeOf(f.holds[uses]).reach + RADIUS;
  const helpless = lies(foe) || foe.phase === 'recover' || foe.state === 'stagger' || foe.state === 'getup' || foe.state === 'pin';
  const threat = foe.state === 'strike' && foe.phase !== 'recover' && far < strikeOf(foe.holds[foe.hand]).reach + RADIUS + 0.4;
  if (threat) {
    if (shield !== undefined && (f.state === 'raise' || random(rng) < guard * 3)) { input.hand[shield] = true; return { x: 0, y: 0 }; }
    if (!f.rollAgain && random(rng) < guard) { input.roll = true; return { x: -way[1] * side - way[0], y: way[0] * side - way[1] }; }
    if (hand !== undefined && random(rng) < guard) { input.hand[hand] = !f.before.hand[hand]; return { x: 0, y: 0 }; }
  }
  if (far < reach - 0.1 && aims && clear && random(rng) < strike * (helpless ? 3 : 1)) input.hand[uses] = !f.before.hand[uses];
  // Who waits stays out of reach of the other one, with the shield up. Who goes for them stands at the edge of their own reach.
  const waits = !helpless && (!brain.bold || (armed(foe) && !armed(f))), wanted = waits ? Math.max(range(foe), reach) + 0.9 : reach - 0.25;
  if (waits && shield !== undefined && far < range(foe) + 0.6) input.hand[shield] = true;
  const k = Math.max(-1, Math.min(1, (far - wanted) * 3)) / (far || 1), around = far < wanted + 1 ? (side * 0.7) / (far || 1) : 0;
  return { x: way[0] * k - way[1] * around, y: way[1] * k + way[0] * around };
}

const TURNS = [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2];
/** Around walls and columns */
function walk(world: World, f: Fighter, input: Input, x: number, y: number): void {
  const far = Math.hypot(x, y);
  if (far < 0.05) return;
  const angle = Math.atan2(y, x), look = input.roll ? ROLL.far : 0.8;
  const free = TURNS.find((turn) => !firstWall(world.arena, f.x, f.y, Math.cos(angle + turn) * look, Math.sin(angle + turn) * look, RADIUS - 0.05, true)) ?? 0;
  const much = Math.min(1, far);
  input.moveX = Math.cos(angle + free) * much;
  input.moveY = Math.sin(angle + free) * much;
}
