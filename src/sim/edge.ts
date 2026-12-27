/** When only two are left and avoid each other: the crowd throws spears from the edge inwards, and what is left in the middle gets smaller. */
import { CLOSING, STEPS_PER_SECOND, STEP, STONE } from './numbers';
import { between, pick, random } from './rng';
import { spearAt } from './stands';
import type { GameEvent, Point, Rect, World } from './types';

/** Where nobody throws at anybody, around the middle. Everything as long as nothing closes. */
export function openGround({ arena: { width, height }, edge }: World): Rect {
  const w = width * (1 - edge), h = height * (1 - edge);
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}
/** inner: so many metres further inside than the line */
export function isOpen(world: World, { x, y }: Point, inner = 0): boolean {
  const open = openGround(world);
  return x >= open.x + inner && y >= open.y + inner && x <= open.x + open.width - inner && y <= open.y + open.height - inner;
}

/** Whether the living fight with each other. What the dead and the crowd throw does not count. */
function meetEachOther(world: World, e: GameEvent): boolean {
  switch (e.type) {
    case 'hit': return e.by >= 0 && world.fighters[e.by]!.state !== 'dead';
    case 'block': case 'clash': case 'punch': return true;
    default: return false;
  }
}

/** At the end of a step. Once it has begun it goes on until the round is over. */
export function closing(world: World): void {
  const alive = world.fighters.filter((f) => f.state !== 'dead');
  if (alive.length !== 2) return;
  if (!world.edge && world.events.some((e) => meetEachOther(world, e))) world.quiet = 0;
  world.quiet += STEP;
  if (!world.edge && (world.quiet < CLOSING.after || world.time < CLOSING.notBefore)) return;
  world.edge = Math.min(CLOSING.most, world.edge + (CLOSING.most / CLOSING.time) * STEP);
  if (world.step % Math.round(CLOSING.every * STEPS_PER_SECOND)) return;
  const outside = alive.filter((f) => !isOpen(world, f));
  if (!outside.length) { spearAt(world, beyond(world)); return; }
  const f = pick(world.rng, outside), ahead = random(world.rng) * STONE.shadow;
  spearAt(world, { x: f.x + f.vx * ahead, y: f.y + f.vy * ahead });
}
/** Just outside of the line, so that all see where it is. Nobody who stands inside is hit by it. */
function beyond(world: World): Point {
  const { rng } = world, { x, y, width, height } = openGround(world), far = CLOSING.beyond, along = random(rng);
  const place = between(rng, 0, width + height) < width
    ? { x: x + along * width, y: pick(rng, [y - far, y + height + far]) } : { x: pick(rng, [x - far, x + width + far]), y: y + along * height };
  return place;
}
