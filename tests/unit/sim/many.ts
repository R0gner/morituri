/**
 * Many rounds: nothing breaks, nobody gets anywhere they do not belong, every round ends. In four files, so that they run at
 * the same time. ROUNDS=all plays all of them (GitHub does, and whoever changes src/sim/), otherwise every tenth.
 */
import { ARENAS, arenaOf, between, botInput, createBrain, createRng, createWorld, emptyInput, numbers, random, stepWorld, whole, wrapDeltaIn, type Brain, type Input, type Rng, type World } from '../../../src/sim';

const LONGEST = 240 * 60;                           // steps
export const start = (people: number, seed: number, shape?: number): World =>
  createWorld({ arena: arenaOf(ARENAS[seed % ARENAS.length]!.id, people, shape), people: Array.from({ length: people }, (_, i) => `p${i}`), seed });

/** Somebody who hammers on everything */
function hammer(rng: Rng, last: Input): Input {
  if (random(rng) > 0.12) return last;
  const angle = between(rng, 0, Math.PI * 2), far = random(rng), often = (share: number): boolean => random(rng) < share;
  return {
    ...emptyInput(), moveX: Math.cos(angle) * far, moveY: Math.sin(angle) * far, lookX: often(0.5) ? between(rng, -1, 1) : 0, lookY: 0,
    strike: often(0.4), take: often(0.3), throw: often(0.15), roll: often(0.1), jump: often(0.3), block: often(0.2),
  };
}

/** What has to be true after every step. Without expect(), that would take most of the time. */
function wrong(world: World): string | null {
  const { arena, fighters, things } = world, { width, height } = arena;
  for (const f of fighters) {
    if (!(f.x >= 0 && f.x < width && f.y >= 0 && f.y < height)) return `${f.id} is outside: ${f.x}, ${f.y}`;
    if (!Number.isFinite(f.vx + f.vy + f.angle + f.time)) return `${f.id} has a number that is none`;
    if (inWall(world, f.x, f.y, numbers.RADIUS)) return `${f.id} is in a wall: ${f.x}, ${f.y}, ${f.state}`;
    if ((f.state === 'pin' || f.state === 'pinned') && fighters[f.other]?.other !== f.id) return `${f.id} is ${f.state} with nobody`;
    if (f.other >= 0 && !['jump', 'pin', 'pinned'].includes(f.state)) return `${f.id} is ${f.state} and has ${f.other}`;
  }
  for (const t of things) {
    if (t.mode !== 'air' && world.step % 30) continue;      // it does not move, so now and then is enough
    if (!(t.x >= 0 && t.x < width && t.y >= 0 && t.y < height)) return `${t.kind} is outside: ${t.x}, ${t.y}`;
    if (inWall(world, t.x, t.y, 0, t.mode === 'air')) return `${t.kind} is in a wall: ${t.x}, ${t.y}, ${t.mode}`;
    if (Math.hypot(t.vx, t.vy) > numbers.FLIGHT.fastest + 0.01) return `${t.kind} is too fast`;
  }
  return null;
}
function inWall({ arena }: World, x: number, y: number, radius: number, flies = false): boolean {
  return arena.walls.some((w) => {
    const [dx, dy] = wrapDeltaIn(arena, x - w.x - w.width / 2, y - w.y - w.height / 2), ox = Math.abs(dx) - w.width / 2, oy = Math.abs(dy) - w.height / 2;
    if (ox >= radius || oy >= radius) return false;
    return (ox < 0 && oy < 0) || Math.hypot(Math.max(0, ox), Math.max(0, oy)) < radius - 0.001;
  }) || arena.columns.some((c) => !(flies && c.low) && Math.hypot(...wrapDeltaIn(arena, x - c.x, y - c.y)) < c.radius + radius - 0.001);
}
function play(world: World, inputs: () => Input[], look = true): void {
  for (let i = 0; world.phase !== 'over'; i++) {
    if (i > LONGEST) throw new Error('It never ends');
    stepWorld(world, inputs());
    const problem = look ? wrong(world) : null;
    if (problem) throw new Error(`${problem} (step ${world.step} in ${world.arena.id})`);
  }
}
export const brainsOf = (world: World, seed: number): Brain[] => world.fighters.map((f) => createBrain((['easy', 'middle', 'hard'] as const)[f.id % 3]!, seed * 10 + f.id));
export function playBots(world: World, seed: number, look = true): void {
  const brains = brainsOf(world, seed);
  play(world, () => world.fighters.map((f) => botInput(world, f.id, brains[f.id]!)), look);
}

const EVERY = process.env.ROUNDS === 'all' ? 1 : 10;
/** The quarter 0 to 3 of 1000 rounds of people who hammer on everything, and of 200 with bots */
export function quarter(part: number): void {
  for (let seed = part; seed < 1000; seed += 4 * EVERY) {
    const rng = createRng(seed), world = start(2 + whole(rng, 7), seed);
    let last = world.fighters.map(emptyInput);
    play(world, () => (last = last.map((input) => hammer(rng, input))));
  }
  for (let seed = part; seed < 200; seed += 4 * EVERY) playBots(start(2 + (seed % 7), seed), seed);
  // The same in windows that are not 16:9
  const { SHAPE: { least, most } } = numbers;
  for (let seed = part; seed < 400; seed += 4 * EVERY) {
    const rng = createRng(seed + 5000), world = start(2 + whole(rng, 7), whole(rng, 6), between(rng, least, most));
    let last = world.fighters.map(emptyInput);
    play(world, () => (last = last.map((input) => hammer(rng, input))));
    playBots(start(2 + whole(rng, 7), whole(rng, 6), whole(rng, 2) ? least : most), seed);
  }
}
