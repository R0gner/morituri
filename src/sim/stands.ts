/** What comes into the arena: boxes, the stones of the dead, and spears when a round takes too long. */
import { hurt, lies, type After } from './blows';
import { isOpen } from './edge';
import { CAN } from './fighter';
import { atan2, cos, hypot, power, sin } from './math';
import { AGAIN, BOXES, FLIGHT, LIFT, MARK, MOST_THINGS, RADIUS, SPEARS, SPEARS_AFTER, STEP, STONE, WEAPONS_STAY } from './numbers';
import { between, pick, random } from './rng';
import { firstWall, place, wrap, wrapDelta } from './space';
import { layDown, newThing } from './things';
import type { Box, Fighter, Input, Point, Stone, Thing, WeaponKind, World } from './types';
import { IN_BOXES, WEAPONS } from './weapons';

/** Half-size of a hatch opening plus clearance for lying things, and extra margin for fallen fighters */
const HATCH = { x: 0.95, y: 0.65, body: 0.35 };
/** Seconds before the weapon is there: from now on the leaves tremble, and from then on there is a hole */
const TREMBLES = LIFT.before + LIFT.opens + LIFT.up, GAPES = LIFT.opens + LIFT.up;
/** Just before picture and sound begin to tremble: a waiting box stays calm until a place is free */
const COMMIT = TREMBLES + 0.05;
/** A box that had to wait goes where another one may just have opened: so many seconds more, until that hatch is shut and can tremble again */
const SHUTS = 1;
/** Whatever lies on a hatch when its leaves go down, or falls into the hole after that, slides off to the side */
const SLIDE = { time: 0.1, out: 0.25, height: 0.46 };

/** So many in all places around the middle. What lies opposite is the same, so nobody has it better. */
function around(world: World, kinds: readonly WeaponKind[], opensIn: number): void {
  const places = world.arena.boxes.slice(1), half = Math.ceil(places.length / 2), inside = Array.from({ length: half }, () => pick(world.rng, kinds));
  places.forEach(({ x, y }, i) => world.boxes.push({ x, y, inside: inside[i % half]!, opensIn }));
}
/** The boxes of the beginning: as many places as people, so everybody finds a shield, and later in the same places a blade. Then something heavy in the middle. */
export function firstBoxes(world: World): void {
  const [middle] = world.arena.boxes, [shields, blades, heavy] = BOXES.first as [number, number, number];
  around(world, IN_BOXES.shields, shields);
  if (middle) world.boxes.push({ x: middle.x, y: middle.y, inside: pick(world.rng, IN_BOXES.heavy), opensIn: heavy });
  world.nextBox = blades - BOXES.ahead;
  world.nextSpear = SPEARS_AFTER;
}

export function boxes(world: World): void {
  if (world.time >= world.nextBox) {
    const [, blades] = BOXES.first as [number, number, number];
    if (world.nextBox < blades) { around(world, IN_BOXES.blades, BOXES.ahead); world.nextBox = BOXES.later - BOXES.ahead; }
    else { world.nextBox += BOXES.every; moreBoxes(world); }
  }
  for (const box of world.boxes) {
    if (box.opensIn >= COMMIT && box.opensIn - STEP < COMMIT && (occupied(world, box, box.inside) || !isOpen(world, box, 0.5))) {
      const other = freePlace(world, -1, box);
      if (other < 0) { box.opensIn = COMMIT; continue; }
      const p = world.arena.boxes[other]!;
      box.x = p.x;
      box.y = p.y;
      if (box.opensIn === COMMIT) box.opensIn += SHUTS;
    }
    box.opensIn -= STEP;
    if (box.opensIn < GAPES) slideOff(world, box);
    if (box.opensIn > 0) continue;
    // Along the lift, as it has come up
    layDown(world, newThing(world, box.inside, box, 0));
    world.events.push({ type: 'box', kind: box.inside, x: box.x, y: box.y });
  }
  world.boxes = world.boxes.filter((b) => b.opensIn > 0);
}
/** Nobody stands in the hole: it grows with the leaves from its middle, so whoever stands there is pushed off gently, and later nobody gets in. Whoever leaps is above it. */
export function outOfHoles(world: World, f: Fighter): void {
  if (f.state === 'jump') return;
  for (const { x, y, opensIn } of world.boxes) {
    if (opensIn >= GAPES || opensIn <= 0) continue;
    const open = Math.min(1, (GAPES - opensIn) / LIFT.opens), [dx, dy] = wrapDelta(world, f.x - x, f.y - y);
    const inX = (LIFT.x + LIFT.feet) * open - Math.abs(dx), inY = (LIFT.y + LIFT.feet) * open - Math.abs(dy);
    if (inX <= 0 || inY <= 0) continue;
    if (inX < inY) place(world.arena, f, f.x + (dx < 0 ? -1 : 1) * Math.min(inX, LIFT.push), f.y);
    else place(world.arena, f, f.x, f.y + (dy < 0 ? -1 : 1) * Math.min(inY, LIFT.push));
  }
}
/** Whether the empty platform at this place may go down again: nothing lies there, and nobody is there or about to be */
export function liftFree(world: World, at: Point): boolean {
  const beside = (p: Point): number => {
    const [dx, dy] = wrapDelta(world, p.x - at.x, p.y - at.y);
    return hypot(Math.max(0, Math.abs(dx) - LIFT.x), Math.max(0, Math.abs(dy) - LIFT.y));
  };
  return !world.things.some((t) => (t.mode === 'ground' || t.falls > 0) && beside(t) < 0.3)
    && !world.fighters.some((f) => beside(f) < 0.8 + hypot(f.vx, f.vy) * 0.6);
}
const isBlade = (kind: WeaponKind | null): boolean => !!kind && WEAPONS[kind].strike.effect === 'kill';
/** Whether a weapon, stone or fallen fighter lies on this hatch. A shield nobody took is no reason for a blade to wait: they come in the same places, and it slides off. */
function occupied(world: World, at: Point, inside: WeaponKind | null = null): boolean {
  const on = (p: Point, extra = 0): boolean => {
    const [dx, dy] = wrapDelta(world, p.x - at.x, p.y - at.y);
    return Math.abs(dx) < HATCH.x + extra && Math.abs(dy) < HATCH.y + extra;
  };
  return world.things.some((t) => (t.mode === 'ground' || t.falls > 0) && !(isBlade(inside) && WEAPONS[t.kind].shield) && on(t))
    || world.fighters.some((f) => (f.state === 'dead' || lies(f)) && on(f, HATCH.body));
}
/** A free open hatch with no box scheduled on it, preferring `prefer` when >= 0. -1: none is free now. */
function freePlace(world: World, prefer: number, skip?: Box): number {
  const { boxes: places } = world.arena;
  const ok = (i: number): boolean => {
    const p = places[i];
    return !!p && isOpen(world, p, 0.5) && !occupied(world, p) && !world.boxes.some((b) => b !== skip && b.x === p.x && b.y === p.y);
  };
  if (prefer >= 0 && ok(prefer)) return prefer;
  const all = places.map((_, i) => i).filter(ok);
  return all.length ? pick(world.rng, all) : -1;
}
/** To the nearest clear side. What is on its way down already comes first to the ground, if there is still time. */
function slideOff(world: World, box: Box): void {
  for (const t of world.things) {
    if ((t.mode !== 'ground' && (!t.falls || box.opensIn > 0)) || t.into >= 0) continue;
    const [dx, dy] = wrapDelta(world, t.x - box.x, t.y - box.y);
    if (Math.abs(dx) >= HATCH.x || Math.abs(dy) >= HATCH.y) continue;
    const alongX = Math.abs(dx) / HATCH.x > Math.abs(dy) / HATCH.y;
    const side = alongX ? (dx < 0 ? -1 : 1) : (dy < 0 ? -1 : 1);
    const tries: readonly [number, number][] = alongX
      ? [[side * (HATCH.x + SLIDE.out) - dx, 0], [-side * (HATCH.x + SLIDE.out) - dx, 0], [0, HATCH.y + SLIDE.out - dy], [0, -(HATCH.y + SLIDE.out) - dy]]
      : [[0, side * (HATCH.y + SLIDE.out) - dy], [0, -side * (HATCH.y + SLIDE.out) - dy], [HATCH.x + SLIDE.out - dx, 0], [-(HATCH.x + SLIDE.out) - dx, 0]];
    const [mx, my] = tries.find(([sx, sy]) => !firstWall(world.arena, t.x, t.y, sx, sy, FLIGHT.radius)) ?? tries[0]!;
    if (t.mode === 'ground') {
      t.mode = 'air';
      t.falls = SLIDE.time;
      t.height = SLIDE.height;
    }
    const left = Math.max(t.falls, SLIDE.time);
    t.falls = left;
    t.vx = mx / left;
    t.vy = my / left;
  }
}
/** Only if somebody would not find one: fewer blades, or fewer shields, lie on the open ground than there are people alive without one */
function moreBoxes(world: World): void {
  const alive = world.fighters.filter((f) => f.state !== 'dead'), open = [...world.things, ...world.boxes.map((b) => ({ ...b, kind: b.inside }))].filter((t) => isOpen(world, t));
  const blades = alive.filter((f) => !isBlade(f.holds[1])).length - open.filter((t) => isBlade(t.kind)).length;
  const shields = alive.filter((f) => !f.holds[0]).length - open.filter((t) => WEAPONS[t.kind].shield).length;
  if (blades <= 0 && shields <= 0) return;
  const { boxes: places } = world.arena, { rng } = world, want = random(rng) < BOXES.heavy ? 0 : 1 + Math.floor(random(rng) * (places.length - 1));
  const index = freePlace(world, want);
  if (index < 0) { world.nextBox = world.time + 1; return; }
  const { x, y } = places[index]!;
  world.boxes.push({ x, y, inside: pick(rng, index ? IN_BOXES[blades >= shields ? 'blades' : 'shields'] : IN_BOXES.heavy), opensIn: BOXES.ahead });
}

/** The dead move their mark and throw with the button to strike, or the one to throw */
export function aim(world: World, f: Fighter, input: Input): void {
  if (world.phase !== 'fight') return;
  const mark = (f.mark ??= { x: f.x, y: f.y, again: STONE.first }), far = Math.max(1, hypot(input.moveX, input.moveY));
  place(world.arena, mark, mark.x + (input.moveX / far) * MARK * STEP, mark.y + (input.moveY / far) * MARK * STEP);
  mark.again = Math.max(0, mark.again - STEP);
  const { early } = f;
  if (mark.again || !(early.strike || early.throw)) return;
  early.strike = early.throw = 0;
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
/** The oldest that lies beyond the closing edge goes, then the oldest stone, then the oldest of everything else. The last weapons on the open ground stay. */
function clearOne(world: World): boolean {
  const { things } = world, few = things.filter((t) => t.mode !== 'air' && isBlade(t.kind) && isOpen(world, t)).length <= WEAPONS_STAY;
  const goes = [(t: Thing) => !isOpen(world, t), (t: Thing) => t.kind === 'stone', (t: Thing) => !few || !isBlade(t.kind)];
  for (const may of goes) {
    const index = things.findIndex((t) => t.mode !== 'air' && may(t));
    if (index < 0) continue;
    things.splice(index, 1);
    return true;
  }
  return false;
}
