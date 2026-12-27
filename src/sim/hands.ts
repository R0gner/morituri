/** What the hands hold: picking up and dropping. */
import { cos, hypot, sin } from './math';
import { FALL, PICKUP, PICKUP_REACH } from './numbers';
import { sees, wrapDelta } from './space';
import { newThing } from './things';
import type { Fighter, HandSide, Point, Thing, WeaponKind, World } from './types';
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

/** How far a hand gets towards somewhere: further ahead of the feet, or of the eyes of somebody who stands */
function reachTo(f: Fighter, dx: number, dy: number, far: number): number {
  const fast = hypot(f.vx, f.vy), ahead = fast > 1 ? (dx * f.vx + dy * f.vy) / fast : dx * cos(f.angle) + dy * sin(f.angle);
  return PICKUP_REACH + (far ? PICKUP.ahead * Math.max(0, ahead / far) : 0);
}
/** Whether a hand can get at it at all: not while it still flies */
const isThere = (t: Thing): boolean => t.mode !== 'air' || t.falls > 0;
const isFree = (world: World, f: Fighter, t: Thing): boolean => t.mode === 'stuck' || sees(world.arena, f, t);

/** What this hand would take now, if its button were pressed: the nearest thing, one ahead before one behind. Something for both hands only if the
 * other hand is empty or nothing else is there. null: nothing, or the hand is full. Changes nothing, the picture asks as well. */
export function wouldTake(world: World, f: Fighter, hand: HandSide): Thing | null {
  if (f.holds[hand]) return null;
  let best: Thing | null = null, least = Infinity;
  for (const t of world.things) {
    if (!isThere(t)) continue;
    const [dx, dy] = wrapDelta(world, t.x - f.x, t.y - f.y);
    if (Math.abs(dx) > PICKUP_REACH + PICKUP.ahead || Math.abs(dy) > PICKUP_REACH + PICKUP.ahead) continue;
    const far = hypot(dx, dy), part = far / reachTo(f, dx, dy, far), order = part + (WEAPONS[t.kind].hands === 2 && f.holds[hand ? 0 : 1] ? 1 : 0);
    if (part <= 1 && order < least && isFree(world, f, t)) { best = t; least = order; }
  }
  return best;
}
/** Whether a press is meant for something that is not in reach yet: it lies close by, or comes into reach before the press has run out */
export function awaits(world: World, f: Fighter): boolean {
  const meant = (at: Point): boolean => {
    const [dx, dy] = wrapDelta(world, at.x - f.x, at.y - f.y), far = hypot(dx, dy);
    if (far <= reachTo(f, dx, dy, far) + PICKUP.close) return true;
    const x = dx - f.vx * PICKUP.early, y = dy - f.vy * PICKUP.early, then = hypot(x, y);
    return then <= reachTo(f, x, y, then);
  };
  return world.things.some((t) => isThere(t) && meant(t)) || world.boxes.some((b) => b.opensIn < PICKUP.early && meant(b));
}

/** Something for both hands makes the other hand drop what it holds */
export function pickUp(world: World, f: Fighter, hand: HandSide): boolean {
  const best = wouldTake(world, f, hand);
  if (!best) return false;
  if (WEAPONS[best.kind].hands === 2) { drop(world, f, hand ? 0 : 1); f.early.hand0 = f.early.hand1 = 0; }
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
