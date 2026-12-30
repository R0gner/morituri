/** Who hits whom. First everything of a step is found out, then all of it happens: whoever dies in a step still kills in it. */
import { CAN, enter, guardOf, push, strikeOf } from './fighter';
import { letGo } from './ground';
import { drop, dropAll } from './hands';
import { asin, atan2, hypot } from './math';
import { CLASH, DOWN, PARRY, PERFECT, PUNCHES, PUSH, RADIUS, STAGGER } from './numbers';
import { sees, turnTo, wrapDelta } from './space';
import type { Fighter, WeaponKind, World } from './types';
import { WEAPONS, type Effect } from './weapons';

/** What happens at the end of the step */
export type After = (() => void)[];

export const lies = (f: Fighter): boolean => f.state === 'down' || f.state === 'missed' || f.state === 'pinned';
const strikes = (f: Fighter): boolean => f.state === 'strike' && f.phase === 'active';

const strikesSoon = (f: Fighter): boolean => f.state === 'strike' && f.phase === 'windup' && f.time >= strikeOf(f.holds[f.hand]).windup - CLASH;

/** Whether the strike of a, as they stand, reaches b */
function reaches(world: World, a: Fighter, b: Fighter, reach: number): boolean {
  const [dx, dy] = wrapDelta(world, b.x - a.x, b.y - a.y), far = hypot(dx, dy);
  return far - RADIUS <= reach && faces(a, dx, dy, strikeOf(a.holds[a.hand]).arc, RADIUS) && sees(world.arena, a, b);
}
/** Whether something so wide in this direction is within an angle in front */
export function faces(f: Fighter, dx: number, dy: number, arc: number, wide = 0): boolean {
  const far = hypot(dx, dy);
  if (far <= wide) return true;
  return Math.abs(turnTo(f.angle, atan2(dy, dx))) <= arc / 2 + asin(wide / far);
}

export function strikeAll(world: World, after: After): void {
  for (const a of world.fighters) {
    if (!strikes(a)) continue;
    for (const b of world.fighters) if (b !== a && !b.safe && CAN[b.state].hit && !a.struck.includes(b.id)) strikeOne(world, a, b, after);
  }
}

function strikeOne(world: World, a: Fighter, b: Fighter, after: After): void {
  const kind = a.holds[a.hand], { reach, effect } = strikeOf(kind);
  if (clashes(world, a, b)) { clash(world, a, b, after); return; }
  if (!reaches(world, a, b, reach)) return;
  if (effect !== 'kill' && lies(b)) return;
  a.struck.push(b.id);
  if (b.state === 'pin') a.struck.push(b.other);    // the strike that frees somebody does not hit them as well
  const [dx, dy] = wrapDelta(world, b.x - a.x, b.y - a.y), angle = dx || dy ? atan2(dy, dx) : a.angle;
  if (covers(b, -dx, -dy) && stops(b, effect)) { blockStrike(world, a, b, angle, after); return; }
  after.push(() => hurt(world, b, { by: a.id, kind: kind ?? 'fist', effect, angle, thrown: false }));
}

/** Both strike at each other in their active time, or one of them a moment later, with something in the hand, and the longer one would reach */
function clashes(world: World, a: Fighter, b: Fighter): boolean {
  const ka = a.holds[a.hand], kb = strikes(b) || strikesSoon(b) ? b.holds[b.hand] : null;
  if (!ka || !kb || b.struck.includes(a.id)) return false;
  const reach = Math.max(strikeOf(ka).reach, strikeOf(kb).reach);
  return reaches(world, a, b, reach) && reaches(world, b, a, reach);
}
function clash(world: World, a: Fighter, b: Fighter, after: After): void {
  a.struck.push(b.id);
  b.struck.push(a.id);
  const [dx, dy] = wrapDelta(world, b.x - a.x, b.y - a.y), angle = atan2(dy, dx);
  world.events.push({ type: 'clash', a: a.id, b: b.id, x: a.x + dx / 2, y: a.y + dy / 2 });
  after.push(() => {
    stagger(a, STAGGER.clash, angle + Math.PI, PUSH.clash);
    stagger(b, STAGGER.clash, angle, PUSH.clash);
  });
}

/** Whether somebody blocks towards what comes from there, with whatever they have */
export function covers(f: Fighter, dx: number, dy: number): boolean {
  const guard = guardOf(f);
  return !!guard && faces(f, dx, dy, guard.arc);
}
/** Whether the block came up at the last moment. With a weapon there is a little more time, for without it a blade kills. Fists have nothing to stop one with. */
export function perfect(f: Fighter): boolean {
  const by = guardOf(f)?.by;
  return !!by && by !== 'fists' && f.sharp && f.blocks <= (by === 'shield' ? PERFECT : PARRY);
}
/** Only a shield stops a blade at any time. Everything else that strikes is stopped by whatever is held up. */
const stops = (f: Fighter, effect: Effect): boolean => effect !== 'kill' || guardOf(f)!.by === 'shield' || perfect(f);

function blockStrike(world: World, a: Fighter, b: Fighter, angle: number, after: After): void {
  const kind = a.holds[a.hand], weapon = kind ? WEAPONS[kind] : null, inTime = perfect(b), broken = !inTime && !!weapon?.breaksBlock, bare = guardOf(b)!.by !== 'shield';
  world.events.push({ type: 'block', who: b.id, by: a.id, kind: kind ?? 'fist', perfect: inTime, broken, x: b.x, y: b.y });
  after.push(() => {
    if (broken) { tear(world, b, angle, STAGGER.broken); return; }
    // A shield or a stone against fists or a blade: the arms hold, but it pushes them away
    if (bare && kind && !inTime) { if (b.state === 'raise') push(b, angle, PUSH.fist); return; }
    stagger(a, inTime ? STAGGER.perfect : STAGGER.blocked, angle + Math.PI, PUSH.block);
    if (!inTime && weapon?.tearsShield) tear(world, b, angle);
  });
}
/** The raised shield is gone */
export function tear(world: World, f: Fighter, angle: number, seconds = STAGGER.torn): void {
  if (f.state !== 'raise') return;
  drop(world, f, f.hand);
  stagger(f, seconds, angle, PUSH.block);
}

export function stagger(f: Fighter, seconds: number, angle: number, speed: number): void {
  if (!CAN[f.state].hit || lies(f)) return;
  enter(f, 'stagger', seconds);
  push(f, angle, speed);
}

export interface Blow { by: number; kind: WeaponKind | 'fist'; effect: Effect; angle: number; thrown: boolean }

export function hurt(world: World, f: Fighter, blow: Blow): void {
  if (f.safe || !CAN[f.state].hit || (blow.effect !== 'kill' && lies(f))) return;
  const { by, kind, effect, angle, thrown } = blow;
  world.events.push({ type: 'hit', who: f.id, by, kind, angle, thrown, kills: effect === 'kill', x: f.x, y: f.y });
  EFFECTS[effect](world, f, blow);
}
const EFFECTS: Record<Effect, (world: World, f: Fighter, blow: Blow) => void> = {
  kill: (world, f, { by, kind, angle }) => die(world, f, by, kind, angle),
  down(world, f, { angle }) {
    if (f.state === 'getup') push(f, angle, PUSH.fist);           // nobody is kept on the ground for ever
    else knock(world, f, angle);
  },
  stone(world, f, { angle }) {
    if (f.state === 'getup') return;
    letGo(world, f);
    stagger(f, STAGGER.stone, angle, PUSH.block);
  },
  push(world, f, { angle }) {
    if (f.state === 'getup') { push(f, angle, PUSH.fist); return; }
    f.fists = f.fistsFor > 0 ? f.fists + 1 : 1;
    if (f.fists === 1) f.fistsFor = PUNCHES.within;
    if (f.fists >= PUNCHES.count) { knock(world, f, angle); return; }
    letGo(world, f);
    stagger(f, STAGGER.fist, angle, PUSH.fist);
  },
};

export function knock(world: World, f: Fighter, angle: number): void {
  if (!CAN[f.state].hit || lies(f)) return;
  letGo(world, f);
  dropAll(world, f);
  enter(f, 'down', DOWN);
  f.fists = f.fistsFor = 0;
  push(f, angle, PUSH.down);
  world.events.push({ type: 'down', who: f.id, x: f.x, y: f.y });
}

export function die(world: World, f: Fighter, by: number, kind: WeaponKind | 'fist', angle: number): void {
  letGo(world, f);
  dropAll(world, f);
  enter(f, 'dead');
  push(f, angle, PUSH.dead);
  world.events.push({ type: 'death', who: f.id, by, kind, angle, x: f.x, y: f.y });
}
