/** What the hands hold: picking up and dropping. */
import { cos, hypot, sin } from './math';
import { FALL, PICKUP, PICKUP_REACH, STEP } from './numbers';
import { sees, wrapDelta } from './space';
import { newThing } from './things';
import type { Fighter, HandSide, Thing, WeaponKind, World } from './types';
import { WEAPONS } from './weapons';

const both = (kind: WeaponKind): boolean => WEAPONS[kind].hands === 2;
/** Where it belongs: a shield left, everything else right. Something for both hands is held by the right one. */
export const handFor = (kind: WeaponKind): HandSide => (WEAPONS[kind].shield ? 0 : 1);
/** Whether every hand it needs is empty */
export const hasRoom = ({ holds: [left, right] }: Fighter, kind: WeaponKind): boolean => (both(kind) ? !left && !right : !(handFor(kind) ? right : left));
/** Something for both hands is the same in both */
export function hold(f: Fighter, kind: WeaponKind): void {
  if (both(kind)) f.holds = [kind, kind];
  else f.holds[handFor(kind)] = kind;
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

/** What the button to pick up would take now: the nearest thing, one ahead before one behind. Changes nothing, the picture asks as well.
 * tap: the nearest one there is room for. swap: something nearer still, or the only thing there, for which the button has to be held,
 * because what is in that hand falls. The same as what is there already is not worth it. */
export function wouldTake(world: World, f: Fighter): { tap: Thing | null; swap: Thing | null } {
  let tap: Thing | null = null, swap: Thing | null = null, least = Infinity, nearest = Infinity;
  for (const t of world.things) {
    if (!isThere(t)) continue;
    const [dx, dy] = wrapDelta(world, t.x - f.x, t.y - f.y);
    if (Math.abs(dx) > PICKUP_REACH + PICKUP.ahead || Math.abs(dy) > PICKUP_REACH + PICKUP.ahead) continue;
    const far = hypot(dx, dy), part = far / reachTo(f, dx, dy, far), room = hasRoom(f, t.kind);
    if (part > 1 || (part >= nearest && (!room || part >= least)) || f.holds[handFor(t.kind)] === t.kind || !isFree(world, f, t)) continue;
    if (room) { tap = t; least = part; }
    if (part >= nearest) continue;
    nearest = part;
    swap = room ? null : t;
  }
  return { tap, swap };
}
/** Whether the button to pick up may be of use in a moment: something is there, comes flying, or lies a step away. For devices that only show it then. */
export function somethingNear(world: World, f: Fighter): boolean {
  const { tap, swap } = wouldTake(world, f);
  return !!tap || !!swap || world.things.some((t) => hasRoom(f, t.kind) && t.owner !== f.id && hypot(...wrapDelta(world, t.x - f.x, t.y - f.y)) < PICKUP.near);
}
/** Somebody has pressed it, and holds it still or not. As long as both a tap and holding on would do something, only letting go says which. */
export function takes(world: World, f: Fighter, held: boolean): void {
  const { tap, swap } = wouldTake(world, f), long = held && f.held >= PICKUP.swap - STEP / 2;
  if (long && swap) { pickUp(world, f, swap); return; }
  if (tap && (long || f.early.take) && !(held && swap)) pickUp(world, f, tap);
}

function pickUp(world: World, f: Fighter, t: Thing): void {
  if (both(t.kind)) dropAll(world, f);
  else drop(world, f, handFor(t.kind));
  world.things.splice(world.things.indexOf(t), 1);
  hold(f, t.kind);
  f.wants = false;
  f.early.take = 0;
  world.events.push({ type: 'pickup', who: f.id, kind: t.kind, hand: handFor(t.kind), x: t.x, y: t.y });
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
