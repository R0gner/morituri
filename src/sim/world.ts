/** One round. For now gladiators only walk: fighting comes with issue #2. */
import { RADIUS, RISE, STEP, WALK } from './numbers';
import { createRng, shuffled } from './rng';
import { wrap, wrapDelta } from './space';
import type { Arena, Before, Fighter, Input, World } from './types';

export const emptyInput = (): Input => ({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, hand: [false, false], throw: [false, false], roll: false, jump: false });
const copyInput = (i: Input): Input => ({ ...i, hand: [i.hand[0], i.hand[1]], throw: [i.throw[0], i.throw[1]] });

export function createWorld({ arena, people, seed }: { arena: Arena; people: string[]; seed: number }): World {
  if (people.length > arena.places.length) throw new Error(`${arena.id} has ${arena.places.length} places, not ${people.length}`);
  const rng = createRng(seed), places = shuffled(rng, arena.places);
  const fighters = people.map((person, id): Fighter => {
    const { x, y } = places[id]!;
    return {
      id, person, x, y, vx: 0, vy: 0, angle: Math.atan2(arena.height / 2 - y, arena.width / 2 - x), state: 'rising', time: 0, phase: null, hand: 1, combo: 0,
      holds: [null, null], low: false, other: -1, punches: 0, rollAgain: 0, before: emptyInput(), mark: null,
    };
  });
  return { step: 0, arena, phase: 'rise', time: 0, fighters, things: [], boxes: [], stones: [], winner: -1, events: [], nextThing: 0, rng };
}

/** One sixtieth of a second. inputs[i] belongs to fighters[i], a missing one does nothing. */
export function stepWorld(world: World, inputs: readonly Input[]): void {
  world.events = [];
  world.step++;
  world.time += STEP;
  if (world.phase === 'rise' && world.time >= RISE) {
    world.phase = 'fight';
    world.time = 0;
    for (const f of world.fighters) { f.state = 'free'; f.time = 0; }
    world.events.push({ type: 'roundStart', x: world.arena.width / 2, y: world.arena.height / 2 });
  }
  for (const f of world.fighters) {
    const input = inputs[f.id] ?? emptyInput();
    f.time += STEP;
    if (f.state === 'free') walk(world, f, input);
    f.before = copyInput(input);
  }
  apart(world);
}

function walk({ arena }: World, f: Fighter, input: Input): void {
  const far = Math.max(1, Math.hypot(input.moveX, input.moveY));
  f.vx = (input.moveX / far) * WALK;
  f.vy = (input.moveY / far) * WALK;
  f.x = wrap(f.x + f.vx * STEP, arena.width);
  f.y = wrap(f.y + f.vy * STEP, arena.height);
  const looks = input.lookX || input.lookY, [x, y] = looks ? [input.lookX, input.lookY] : [f.vx, f.vy];
  if (x || y) f.angle = Math.atan2(y, x);
}

/** Nobody stands in somebody else */
function apart(world: World): void {
  for (const a of world.fighters) for (const b of world.fighters) {
    if (b.id <= a.id) continue;
    const [dx, dy] = wrapDelta(world, b.x - a.x, b.y - a.y), far = Math.hypot(dx, dy), much = RADIUS * 2 - far;
    if (much <= 0) continue;
    const nx = far ? dx / far : 1, ny = far ? dy / far : 0;
    a.x = wrap(a.x - (nx * much) / 2, world.arena.width);
    a.y = wrap(a.y - (ny * much) / 2, world.arena.height);
    b.x = wrap(b.x + (nx * much) / 2, world.arena.width);
    b.y = wrap(b.y + (ny * much) / 2, world.arena.height);
  }
}

/** Where everything is now, to be called before a step. */
export const remember = (world: World): Before => ({
  fighters: world.fighters.map(({ x, y, angle }) => ({ x, y, angle })),
  things: new Map(world.things.map(({ id, x, y, angle, height }) => [id, { x, y, angle, height }])),
});
