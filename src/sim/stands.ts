/** What comes into the arena: boxes, the stones of the dead, and spears when a round takes too long. */
import { hurt, lies, type After } from './blows';
import { CAN } from './fighter';
import { atan2, cos, hypot, power, sin } from './math';
import { AGAIN, BOXES, MARK, MOST_THINGS, RADIUS, SPEARS, SPEARS_AFTER, STEP, STONE } from './numbers';
import { between, pick, random } from './rng';
import { place, wrap, wrapDelta } from './space';
import { layDown, newThing } from './things';
import type { Fighter, Input, Point, Stone, WeaponKind, World } from './types';
import { IN_BOXES, WEAPONS } from './weapons';

/** The boxes of the beginning. What lies opposite is the same, so nobody has it better: first shields, then blades, then something heavy in the middle. */
export function firstBoxes(world: World): void {
  const [middle, ...around] = world.arena.boxes, { rng } = world;
  const [shields, blades, heavy] = BOXES.first as [number, number, number];
  const put = (places: Point[], first: readonly WeaponKind[], opensIn: number): void => {
    const half = Math.ceil(places.length / 2), kinds = Array.from({ length: half }, () => pick(rng, first));
    places.forEach(({ x, y }, i) => world.boxes.push({ x, y, inside: kinds[i % half]!, opensIn }));
  };
  put(around.filter((_, i) => i % 2 === 0), IN_BOXES.shields, shields);
  put(around.filter((_, i) => i % 2 === 1), IN_BOXES.blades, blades);
  if (middle) put([middle], IN_BOXES.heavy, heavy);
  world.nextBox = heavy + BOXES.every;
  world.nextSpear = SPEARS_AFTER;
}

export function boxes(world: World): void {
  if (world.time >= world.nextBox) {
    world.nextBox += BOXES.every;
    moreBoxes(world);
  }
  for (const box of world.boxes) {
    box.opensIn -= STEP;
    if (box.opensIn > 0) continue;
    layDown(world, newThing(world, box.inside, box, between(world.rng, -Math.PI, Math.PI)));
    world.events.push({ type: 'box', kind: box.inside, x: box.x, y: box.y });
  }
  world.boxes = world.boxes.filter((b) => b.opensIn > 0);
}
/** Only if fewer blades lie around than people are alive. */
function moreBoxes(world: World): void {
  const lying = world.things.filter((t) => WEAPONS[t.kind].strike.effect === 'kill').length + world.boxes.length;
  if (lying >= world.fighters.filter((f) => f.state !== 'dead').length) return;
  const { boxes: places } = world.arena, { rng } = world, index = random(rng) < BOXES.heavy ? 0 : 1 + Math.floor(random(rng) * (places.length - 1));
  const { x, y } = places[index] ?? places[0]!;
  world.boxes.push({ x, y, inside: pick(rng, index ? [...IN_BOXES.blades, ...IN_BOXES.shields] : IN_BOXES.heavy), opensIn: BOXES.ahead });
}

/** The dead move their mark and throw with any hand button */
export function aim(world: World, f: Fighter, input: Input): void {
  if (world.phase !== 'fight') return;
  const mark = (f.mark ??= { x: f.x, y: f.y, again: STONE.first }), far = Math.max(1, hypot(input.moveX, input.moveY));
  place(world.arena, mark, mark.x + (input.moveX / far) * MARK * STEP, mark.y + (input.moveY / far) * MARK * STEP);
  mark.again = Math.max(0, mark.again - STEP);
  const { early } = f;
  if (mark.again || !(early.hand0 || early.hand1 || early.throw0 || early.throw1)) return;
  early.hand0 = early.hand1 = early.throw0 = early.throw1 = 0;
  mark.again = AGAIN.four - AGAIN.sooner * Math.max(0, world.fighters.length - 4);
  fromTheStands(world, { x: mark.x, y: mark.y, from: f.id, landsIn: STONE.shadow, kind: 'stone' });
}
function fromTheStands(world: World, stone: Stone): void {
  const { x, y, from, landsIn, kind } = stone;
  world.stones.push(stone);
  world.events.push({ type: 'stoneThrown', from, landsIn, kind, x, y });
}

/** Near somebody, or where they will be, one after the other and ever faster */
export function spears(world: World): void {
  if (world.time < world.nextSpear) return;
  const { rng } = world, late = world.nextSpear - SPEARS_AFTER;
  world.nextSpear += Math.max(SPEARS.least, SPEARS.every * power(SPEARS.quicker, late));
  const f = pick(rng, world.fighters.filter((o) => o.state !== 'dead')), ahead = random(rng) * STONE.shadow;
  const angle = between(rng, 0, Math.PI * 2), far = random(rng) * SPEARS.beside;
  spearAt(world, { x: f.x + f.vx * ahead + cos(angle) * far, y: f.y + f.vy * ahead + sin(angle) * far });
}
/** The crowd throws a spear */
export function spearAt(world: World, { x, y }: Point): void {
  fromTheStands(world, { x: wrap(x, world.arena.width), y: wrap(y, world.arena.height), from: -1, landsIn: STONE.shadow, kind: 'spear' });
}

export function landStones(world: World, after: After): void {
  for (const s of world.stones) {
    s.landsIn -= STEP;
    if (s.landsIn > 0) continue;
    const { kind, from, x, y } = s;
    world.events.push({ type: 'stoneLands', from, kind, x, y });
    if (world.phase === 'fight') for (const f of world.fighters) {
      const [dx, dy] = wrapDelta(world, f.x - x, f.y - y);
      if (!CAN[f.state].hit || hypot(dx, dy) > STONE.radius[kind] + RADIUS) continue;
      if (kind === 'stone' && (f.spared || lies(f))) continue;
      const angle = dx || dy ? atan2(dy, dx) : f.angle, effect = kind === 'stone' ? 'stone' : WEAPONS[kind].throw.effect;
      if (kind === 'stone') f.spared = AGAIN.spared;
      after.push(() => hurt(world, f, { by: from, kind, effect, angle, thrown: true }));
    }
    layDown(world, newThing(world, kind, s, between(world.rng, -Math.PI, Math.PI)));
  }
  world.stones = world.stones.filter((s) => s.landsIn > 0);
  while (world.things.length > MOST_THINGS) if (!clearOne(world)) return;
}
/** The oldest stone that lies around goes, then the oldest of everything else */
function clearOne(world: World): boolean {
  const { things } = world, stone = things.findIndex((t) => t.mode === 'ground' && t.kind === 'stone');
  const index = stone < 0 ? things.findIndex((t) => t.mode !== 'air') : stone;
  if (index >= 0) things.splice(index, 1);
  return index >= 0;
}
