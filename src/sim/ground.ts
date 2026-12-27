/** On the ground: jumping on somebody who is down, sitting on them, getting off. `other` is the one below or above. */
import { die } from './blows';
import { enter, HAND_BUTTON, HANDS } from './fighter';
import { atan2, hypot } from './math';
import { GETUP, JUMP, PIN, STAGGER, STEP } from './numbers';
import { place, sees, wrapDelta } from './space';
import type { Fighter, HandSide, Input, World } from './types';
import { WEAPONS } from './weapons';

const below = (f: Fighter): boolean => f.state === 'down' || f.state === 'getup';

/** On the nearest one who is down. Whether there is one. */
export function jumpOn(world: World, f: Fighter): boolean {
  let best: Fighter | null = null, least = JUMP.reach;
  for (const o of world.fighters) {
    if (o.state !== 'down') continue;
    const [dx, dy] = wrapDelta(world, o.x - f.x, o.y - f.y), far = hypot(dx, dy);
    if (far <= least && sees(world.arena, f, o)) { best = o; least = far; }
  }
  if (!best) return false;
  f.early.jump = 0;
  enter(f, 'jump', JUMP.time);
  f.other = best.id;
  world.events.push({ type: 'jump', who: f.id, on: best.id, x: f.x, y: f.y });
  return true;
}

export function whileJumping(world: World, f: Fighter): void {
  const o = world.fighters[f.other]!, left = f.lasts - f.time, [dx, dy] = wrapDelta(world, o.x - f.x, o.y - f.y);
  const part = Math.min(1, STEP / Math.max(STEP, left + STEP));
  place(world.arena, f, f.x + dx * part, f.y + dy * part);
  if (dx || dy) f.angle = atan2(dy, dx);
  f.vx = f.vy = 0;
  if (left > 0) return;
  if (!below(o)) {                                  // somebody else was quicker, or they are up already
    f.other = -1;
    enter(f, 'stagger', STAGGER.off);
    return;
  }
  enter(f, 'pin', PIN.every);
  enter(o, 'pinned');
  o.other = f.id;
  o.punches = 0;
  o.vx = o.vy = 0;
}

/** Sitting on somebody. `lasts` is when the next punch is possible. A blade in the hand needs only one. */
export function onTop(world: World, f: Fighter, input: Input): void {
  const o = world.fighters[f.other]!;
  place(world.arena, f, o.x, o.y);
  if (f.early.roll || f.time >= PIN.longest) {
    f.early.roll = 0;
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
