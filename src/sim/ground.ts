/** On the ground: throwing oneself onto somebody who is down, or beside them, sitting on them, getting off. `other` is the one below or above. */
import { die } from './blows';
import { enter, HAND_BUTTON, HANDS, push } from './fighter';
import { hypot } from './math';
import { GETUP, JUMP, PIN, STEP } from './numbers';
import { place, sees, wrapDelta } from './space';
import type { Fighter, HandSide, Input, World } from './types';
import { WEAPONS } from './weapons';

/** Whoever can be jumped on: on the ground, and nobody sits on them yet */
const below = (f: Fighter): boolean => f.state === 'down' || f.state === 'missed' || f.state === 'getup';

/** Forward onto the ground, whoever lies there or not. The way is decided with it. */
export function beginJump(world: World, f: Fighter): void {
  f.early.jump = 0;
  enter(f, 'jump', JUMP.time);
  push(f, f.angle, JUMP.far / JUMP.time);
  world.events.push({ type: 'jump', who: f.id, x: f.x, y: f.y });
}
export function whileJumping(world: World, f: Fighter): void {
  place(world.arena, f, f.x + f.vx * STEP, f.y + f.vy * STEP);
  if (f.time < f.lasts - STEP / 2) return;
  const o = lands(world, f);
  f.vx = f.vy = f.early.jump = 0;
  world.events.push({ type: 'lands', who: f.id, on: o ? o.id : -1, x: f.x, y: f.y });
  if (!o) { enter(f, 'missed', JUMP.missed); return; }
  enter(f, 'pin', PIN.every);
  enter(o, 'pinned');
  f.other = o.id;
  o.other = f.id;
  o.punches = 0;
  o.vx = o.vy = 0;
}
/** The nearest one on the ground, roughly where they land */
function lands(world: World, f: Fighter): Fighter | null {
  let best: Fighter | null = null, least = JUMP.near;
  for (const o of world.fighters) {
    if (o === f || !below(o)) continue;
    const far = hypot(...wrapDelta(world, o.x - f.x, o.y - f.y));
    if (far <= least && sees(world.arena, f, o)) { best = o; least = far; }
  }
  return best;
}

/** Sitting on somebody. `lasts` is when the next punch is possible. A blade in the hand needs only one. */
export function onTop(world: World, f: Fighter, input: Input): void {
  const o = world.fighters[f.other]!, [dx, dy] = wrapDelta(world, o.x - f.x, o.y - f.y), part = Math.min(1, STEP / Math.max(STEP, PIN.slide - f.time + STEP));
  place(world.arena, f, f.x + dx * part, f.y + dy * part);
  if (f.time < PIN.stays) f.early.jump = f.early.roll = 0;
  if (f.early.jump || f.early.roll || f.time >= PIN.longest) {
    f.early.jump = f.early.roll = 0;
    letGo(world, f);
    enter(f, 'getup', JUMP.off);
    return;
  }
  const hand = punching(f, input);
  if (hand === null || f.time < f.lasts) return;
  const kind = f.holds[hand], blade = !!kind && WEAPONS[kind].strike.effect === 'kill';
  f.hand = hand;
  f.lasts = f.time + PIN.every;
  f.early.hand0 = f.early.hand1 = 0;
  o.punches = blade ? PIN.kills : o.punches + 1;
  world.events.push({ type: 'punch', who: f.id, on: o.id, left: PIN.kills - o.punches, x: o.x, y: o.y });
  if (o.punches >= PIN.kills) die(world, o, f.id, kind ?? 'fist', f.angle);
}
/** The hand that is pressed, or held. Both: one after the other. */
function punching(f: Fighter, input: Input): HandSide | null {
  const pressed = HANDS.filter((hand) => input.hand[hand] || f.early[HAND_BUTTON[hand]]);
  return pressed.length === 2 ? (f.hand ? 0 : 1) : pressed[0] ?? null;
}

/** Whoever sits on somebody or lies below somebody comes free of them, because something happens to one of them */
export function letGo(world: World, f: Fighter): void {
  const o = world.fighters[f.other];
  f.other = -1;
  if (!o || o.other !== f.id) return;
  o.other = -1;
  if (f.state === 'pin') enter(o, 'getup', GETUP);
  else enter(o, 'getup', JUMP.off);
}
