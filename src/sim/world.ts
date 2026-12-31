/** One round: the order in which a step happens, its beginning and its end. */
import { die, strikeAll, type After } from './blows';
import { closing } from './edge';
import { act, CAN, enter, keep, press } from './fighter';
import { atan2, cos, hypot, sin } from './math';
import { APART, APART_UP, RADIUS, RISE, SAFE, STEP } from './numbers';
import { createRng, shuffled, whole } from './rng';
import { outOfWalls, place, turnTo, wrapDelta, wrapDeltaIn } from './space';
import { boxes, firstBoxes, landStones, outOfHoles, spears } from './stands';
import { moveThings } from './things';
import type { Arena, Before, Fighter, Frame, Going, Input, World } from './types';

export const emptyInput = (): Input => ({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, strike: false, block: false, throw: false, take: false, roll: false, jump: false });
const NOTHING: Input = emptyInput();

export function createWorld({ arena, people, seed }: { arena: Arena; people: string[]; seed: number }): World {
  if (people.length > arena.places.length) throw new Error(`${arena.id} has ${arena.places.length} places, not ${people.length}`);
  // As far from each other as possible, and everybody somewhere else every time
  const rng = createRng(seed), count = arena.places.length, first = whole(rng, count);
  const places = shuffled(rng, people.map((_, i) => arena.places[(first + Math.floor((i * count) / people.length)) % count]!));
  const fighters = people.map((person, id): Fighter => {
    const { x, y } = places[id]!;
    return {
      id, person, x, y, vx: 0, vy: 0, angle: atan2(arena.height / 2 - y, arena.width / 2 - x), state: 'rising', time: 0, lasts: 0, phase: null,
      hand: 1, combo: 0, row: 0, struck: [], holds: [null, null], low: false, other: -1, punches: 0, fists: 0, fistsFor: 0, rollAgain: 0, walked: 0,
      before: emptyInput(), early: { strike: 0, throw: 0, take: 0, roll: 0, jump: 0 }, held: 9, fresh: false, wants: false, blocks: 9, sharp: false, lowers: 0, spared: 0, safe: 0, mark: null,
    };
  });
  return {
    step: 0, arena, phase: 'rise', time: 0, fighters, things: [], boxes: [], stones: [], leaving: [], winner: -1, events: [], nextThing: 0, nextBox: 0, nextSpear: 0, quiet: 0, edge: 0, rng,
  };
}

/** One sixtieth of a second. inputs[i] belongs to fighters[i], a missing one does nothing. */
export function stepWorld(world: World, inputs: readonly Input[]): void {
  world.events = [];
  world.step++;
  world.time += STEP;
  if (world.phase === 'rise' && world.time >= RISE) begin(world);
  const count = world.fighters.length, alive = living(world);
  for (const person of world.leaving.splice(0)) goes(world, person);
  for (let i = 0; i < count; i++) {                 // another one first in every step: nobody always gets the weapon both reach for
    const f = world.fighters[(i + world.step) % count]!, input = inputs[f.id] ?? NOTHING;
    press(f, input);
    act(world, f, input);
    keep(f.before, input);
  }
  apart(world);
  const after: After = [];
  if (world.phase === 'fight') {
    strikeAll(world, after);
    boxes(world);
    spears(world);
  }
  moveThings(world, after);
  landStones(world, after);
  for (const happens of after) happens();
  if (world.phase !== 'fight') return;
  closing(world);
  judge(world, alive);
}

/** Somebody has gone in the middle of a round. Whoever comes plays from the next one on. */
export function leave(world: World, person: string): void { world.leaving.push(person); }
/** The device of somebody is gone, and nobody knows yet for how long: nothing hits them meanwhile */
export function shelter(world: World, person: string): void {
  const f = world.fighters.find((o) => o.person === person);
  if (f) f.safe = SAFE;
}
function goes(world: World, person: string): void {
  const f = world.fighters.find((o) => o.person === person);
  if (f && f.state !== 'dead' && world.phase !== 'over') die(world, f, -1, 'fist', f.angle);
}

function begin(world: World): void {
  world.phase = 'fight';
  world.time = 0;
  for (const f of world.fighters) if (f.state !== 'dead') enter(f, 'free');
  firstBoxes(world);
  world.events.push({ type: 'roundStart', x: world.arena.width / 2, y: world.arena.height / 2 });
}

const living = (world: World): number => world.fighters.reduce((n, f) => n + (f.state === 'dead' ? 0 : 1), 0);

/** Whether the round is over. Somebody alone in the arena, to try things, goes on until they are dead. */
function judge(world: World, before: number): void {
  const alive = living(world), x = world.arena.width / 2, y = world.arena.height / 2;
  if (alive === 2 && before > 2) world.events.push({ type: 'twoLeft', x, y });
  if (alive > (world.fighters.length > 1 ? 1 : 0)) return;
  world.phase = 'over';
  world.time = 0;
  world.winner = world.fighters.findIndex((f) => f.state !== 'dead');
  world.events.push({ type: 'roundOver', winner: world.winner, x, y });
}

/** Nearer than that they are on one spot, and there is no line between them */
const SPOT = 1e-6;
/** Then whoever got off steps back from whom they look at. That takes longer than getting up, so `lasts` says who it was. The way from a to b. */
function fromEachOther(a: Fighter, b: Fighter): [number, number] {
  return b.lasts > a.lasts ? [-cos(b.angle), -sin(b.angle)] : [cos(a.angle), sin(a.angle)];
}
/** Nobody stands in somebody else, and nobody in a wall */
function apart(world: World): void {
  const { arena, fighters } = world;
  for (let i = 0; i < fighters.length; i++) for (let j = i + 1; j < fighters.length; j++) {
    const a = fighters[i]!, b = fighters[j]!;
    if (!CAN[a.state].stands || !CAN[b.state].stands) continue;
    const [dx, dy] = wrapDelta(world, b.x - a.x, b.y - a.y);
    if (Math.abs(dx) >= RADIUS * 2 || Math.abs(dy) >= RADIUS * 2) continue;
    const far = hypot(dx, dy), up = a.state === 'getup' && b.state === 'getup', much = Math.min(up ? APART_UP : APART, RADIUS - far / 2);
    if (much <= 0) continue;
    const [nx, ny] = far > SPOT ? [dx / far, dy / far] : fromEachOther(a, b);
    place(arena, a, a.x - nx * much, a.y - ny * much);
    place(arena, b, b.x + nx * much, b.y + ny * much);
  }
  for (const f of fighters) { outOfHoles(world, f); outOfWalls(arena, f, RADIUS); }
}

/** Somebody between two steps, 0: as before, 1: as now, the short way around the edge. Without their speed and their stride a body would
 * lean and swing in jumps while it goes evenly, back and forth, on every screen with other pictures than 60 per second. */
export function midway(arena: Arena, before: Going | undefined, now: Fighter, blend: number): Fighter {
  if (!before || blend >= 1) return now;
  const rest = 1 - blend, [dx, dy] = wrapDeltaIn(arena, now.x - before.x, now.y - before.y);
  return {
    ...now, x: now.x - dx * rest, y: now.y - dy * rest, angle: now.angle - turnTo(before.angle, now.angle) * rest,
    vx: now.vx - (now.vx - before.vx) * rest, vy: now.vy - (now.vy - before.vy) * rest, walked: now.walked - (now.walked - before.walked) * rest,
  };
}
/** So many seconds of the rules go by in one that is seen, never less than one: after the last kill the movements themselves are slow */
export const paceOf = (slow: number): number => Math.max(1, slow);
/** Seconds of the rules from this picture to the last step: whatever takes its time from the world is so much too late. Not every picture is between two steps next to each other. */
export const restOf = ({ world, before, blend }: Pick<Frame, 'world' | 'before' | 'blend'>): number => (1 - blend) * Math.max(0, world.step - before.step) * STEP;
/** Where everything is now, to be called before a step. */
export const remember = (world: World): Before => ({
  step: world.step,
  fighters: world.fighters.map(({ x, y, angle, vx, vy, walked }) => ({ x, y, angle, vx, vy, walked })),
  things: new Map(world.things.map(({ id, x, y, angle, height }) => [id, { x, y, angle, height }])),
});
