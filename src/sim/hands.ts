/** What the hands hold: picking up and dropping. */
import { cos, hypot, sin } from './math';
import { FALL, PICKUP_REACH } from './numbers';
import { sees, wrapDelta } from './space';
import { newThing } from './things';
import type { Fighter, HandSide, Thing, WeaponKind, World } from './types';
import { WEAPONS } from './weapons';

/** Something for both hands is the same in both */
export function hold(f: Fighter, hand: HandSide, kind: WeaponKind): void {
  if (WEAPONS[kind].hands === 2) f.holds = [kind, kind];
  else f.holds[hand] = kind;
}
/** Takes it out of the hand, or out of both */
export function empty(f: Fighter, hand: HandSide): WeaponKind | null {
  const kind = f.holds[hand];
  if (kind && WEAPONS[kind].hands === 2) f.holds = [null, null];
  else f.holds[hand] = null;
  return kind;
}

/** The nearest thing in reach. Something for both hands only counts if nothing else is there and makes the other hand drop what it holds. */
export function pickUp(world: World, f: Fighter, hand: HandSide): boolean {
  const other: HandSide = hand ? 0 : 1;
  let best: Thing | null = null, least = Infinity;
  for (const t of world.things) {
    if (t.mode === 'air') continue;
    const [dx, dy] = wrapDelta(world, t.x - f.x, t.y - f.y), far = hypot(dx, dy);
    if (far > PICKUP_REACH || (t.mode === 'ground' && !sees(world.arena, f, t))) continue;
    const order = far + (WEAPONS[t.kind].hands === 2 && f.holds[other] ? PICKUP_REACH : 0);
    if (order < least) { best = t; least = order; }
  }
  if (!best) return false;
  if (WEAPONS[best.kind].hands === 2) drop(world, f, other);
  world.things.splice(world.things.indexOf(best), 1);
  hold(f, hand, best.kind);
  world.events.push({ type: 'pickup', who: f.id, kind: best.kind, hand, x: best.x, y: best.y });
  return true;
}

/** It falls next to them, to the side of the hand */
export function drop(world: World, f: Fighter, hand: HandSide): void {
  const kind = empty(f, hand);
  if (!kind) return;
  const side = f.angle + (hand ? 1 : -1) * Math.PI / 2;
  const t = newThing(world, kind, f, side);
  t.vx = cos(side) * FALL.hand;
  t.vy = sin(side) * FALL.hand;
  t.falls = FALL.time;
  world.events.push({ type: 'drop', who: f.id, kind, x: f.x, y: f.y });
}
export function dropAll(world: World, f: Fighter): void {
  drop(world, f, 0);
  drop(world, f, 1);
}
