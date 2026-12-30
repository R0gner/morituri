/** What a gladiator does with their buttons: walk, turn, begin and end a state. Whom they hit stands in blows.ts. */
import { atan2, cos, hypot, sin } from './math';
import { ASKEW, EARLY, GETUP, GRIP, GUARD_ARC, PICKUP, RADIUS, REST, ROLL, ROLL_UP, ROW, SLOWED, STEP, STRIDE, THROW, TURN, WALK } from './numbers';
import { awaits, pickUp } from './hands';
import { lies } from './blows';
import { beginJump, onTop, whileJumping } from './ground';
import { place, turnTo, wrapDelta } from './space';
import { aim } from './stands';
import { throwIt } from './things';
import type { Button, Fighter, FighterState, HandSide, Input, StrikePhase, WeaponKind, World } from './types';
import { FIST, WEAPONS, type Strike } from './weapons';

/** What can be done in which state. act: strike, throw, roll, pick up, block. Whoever blocks can only roll and jump. stands: others cannot walk through. aloft: what flies hits. */
interface Can { act: boolean; stands: boolean; aloft: boolean; hit: boolean }
const can = (act: boolean, stands: boolean, aloft: boolean, hit: boolean): Can => ({ act, stands, aloft, hit });
export const CAN: Readonly<Record<FighterState, Can>> = {
  rising: can(false, true, false, false),
  free: can(true, true, true, true),
  strike: can(false, true, true, true),
  raise: can(true, true, true, true),
  throw: can(false, true, true, true),
  roll: can(false, false, true, true),              // the first part of it is low
  stagger: can(false, true, true, true),
  down: can(false, false, false, true),
  getup: can(false, true, false, true),
  jump: can(false, false, true, true),
  missed: can(false, false, false, true),
  pin: can(false, false, true, true),
  pinned: can(false, false, false, false),          // whoever sits on them is in the way of everything
  dead: can(false, false, false, false),
};

export function enter(f: Fighter, state: FighterState, lasts = 0): void {
  f.state = state;
  f.time = 0;
  f.lasts = lasts;
  f.phase = null;
  f.low = false;
}

/** The numbers of a strike with this in the hand */
export const strikeOf = (kind: WeaponKind | null): Strike => (kind ? WEAPONS[kind].strike : FIST);
export const HANDS: readonly HandSide[] = [0, 1];
/** Whether this hand holds a shield */
export const shieldIn = (f: Fighter, hand: HandSide): boolean => !!f.holds[hand] && !!WEAPONS[f.holds[hand]!].shield;

/** Which hand blocks: the one with a shield, else the one with a weapon, else both fists are up */
export const blocksWith = (f: Fighter): HandSide => HANDS.find((h) => shieldIn(f, h)) ?? (f.holds[1] || !f.holds[0] ? 1 : 0);
/** What somebody blocks with, and the whole angle it covers. null: they do not. */
export function guardOf(f: Fighter): { by: 'fists' | 'weapon' | 'shield'; arc: number } | null {
  if (f.state !== 'raise') return null;
  const kind = f.holds[f.hand], shield = kind && WEAPONS[kind].shield;
  return shield ? { by: 'shield', arc: shield.arc } : { by: kind ? 'weapon' : 'fists', arc: GUARD_ARC };
}

/** The buttons of the two hands in Fighter.early */
export const HAND_BUTTON = ['hand0', 'hand1'] as const;
const THROW_BUTTON = ['throw0', 'throw1'] as const;

/** What is new in this step counts for a moment longer */
export function press(f: Fighter, input: Input): void {
  const { early, before } = f;
  const wait = (button: Button, down: boolean, was: boolean, lasts = EARLY): void => {
    if (down && !was) { early[button] = lasts; return; }
    if (early[button]) early[button] = Math.max(0, early[button] - STEP);
  };
  wait('roll', input.roll, before.roll);
  wait('jump', input.jump, before.jump);
  if (input.block && !before.block) { f.sharp = f.blocks >= REST; f.blocks = 0; } else f.blocks += STEP;
  for (const hand of HANDS) {
    wait(THROW_BUTTON[hand], input.throw[hand], before.throw[hand]);
    wait(HAND_BUTTON[hand], input.hand[hand], before.hand[hand], f.holds[hand] || f.state === 'pin' || f.state === 'dead' ? EARLY : PICKUP.early);
    if (!input.hand[hand] || before.hand[hand]) { f.held[hand] += STEP; continue; }
    f.fresh[hand] = f.held[hand] >= REST;
    f.held[hand] = 0;
  }
}
/** What was pressed in this step, for the next one */
export function keep(before: Input, { moveX, moveY, lookX, lookY, hand, throw: throws, roll, jump, block }: Input): void {
  before.moveX = moveX; before.moveY = moveY; before.lookX = lookX; before.lookY = lookY; before.roll = roll; before.jump = jump; before.block = block;
  for (const side of HANDS) { before.hand[side] = hand[side]; before.throw[side] = throws[side]; }
}

/** One step of one gladiator */
export function act(world: World, f: Fighter, input: Input): void {
  f.time += STEP;
  f.rollAgain = Math.max(0, f.rollAgain - STEP);
  f.fistsFor = Math.max(0, f.fistsFor - STEP);
  f.spared = Math.max(0, f.spared - STEP);
  f.safe = Math.max(0, f.safe - STEP);
  if (f.state !== 'strike') f.row = Math.max(0, f.row - STEP);
  WHILE[f.state](world, f, input);
  if (CAN[f.state].act) choose(world, f, input);
  move(world, f, input);
}

const nothing = (): void => {};
/** What goes on by itself in a state, above all how it ends */
const WHILE: Record<FighterState, (world: World, f: Fighter, input: Input) => void> = {
  rising: nothing,
  free: nothing,
  strike: whileStriking,
  raise: whileRaised,
  throw: whileThrowing,
  roll(_, f) {
    f.low = f.time < ROLL.low;
    if (f.time >= ROLL.time) enter(f, 'free');
  },
  stagger: untilOver('free'),
  down(world, f, input) {
    if (f.early.roll && f.time >= ROLL_UP) { beginRoll(world, f, input); return; }
    if (f.time >= f.lasts) enter(f, 'getup', GETUP);
  },
  getup: untilOver('free'),
  jump: whileJumping,
  missed: (_, f) => { if (f.time >= f.lasts) enter(f, 'getup', GETUP); },
  pin: onTop,
  pinned: nothing,
  dead: (world, f, input) => aim(world, f, input),
};
function untilOver(next: FighterState) {
  return (_: World, f: Fighter): void => { if (f.time >= f.lasts) enter(f, next); };
}

function phaseAt(time: number, { windup, active, recover }: Strike): StrikePhase | null {
  if (time < windup) return 'windup';
  if (time < windup + active) return 'active';
  return time < windup + active + recover ? 'recover' : null;
}
function whileStriking(world: World, f: Fighter): void {
  const phase = phaseAt(f.time, strikeOf(f.holds[f.hand]));
  if (phase === 'active' && f.phase === 'windup') world.events.push({ type: 'swing', who: f.id, kind: f.holds[f.hand] ?? 'fist', x: f.x, y: f.y });
  f.phase = phase;
  if (!phase) enter(f, 'free');
}
function whileRaised(_: World, f: Fighter, input: Input): void {
  if (!input.block) enter(f, 'free');
}
function whileThrowing(world: World, f: Fighter): void {
  const kind = f.holds[f.hand];
  if (f.phase === 'windup' && kind && f.time < WEAPONS[kind].throw.windup) return;
  if (f.phase === 'windup') {
    throwIt(world, f);
    f.phase = 'recover';
    f.lasts = f.time + THROW.recover;
  }
  if (f.time >= f.lasts) enter(f, 'free');
}

/** What was pressed, the most urgent first. The rest waits, or runs out. */
function choose(world: World, f: Fighter, input: Input): void {
  if (f.early.roll && !f.rollAgain) { beginRoll(world, f, input); return; }
  if (f.early.jump) { beginJump(world, f); return; }
  // Nothing else goes with it. What is pressed meanwhile waits, or runs out.
  if (input.block) { if (f.state !== 'raise') { enter(f, 'raise'); f.hand = blocksWith(f); } return; }
  for (const hand of HANDS) if (f.early[THROW_BUTTON[hand]] && f.holds[hand]) { beginThrow(f, hand); return; }
  for (const hand of HANDS) {
    const left = f.early[HAND_BUTTON[hand]];
    if (!left) continue;
    f.early[HAND_BUTTON[hand]] = 0;
    if (useHand(world, f, hand, left)) return;
  }
}

/** Whether something has begun by it. left: seconds in which the press still counts. */
function useHand(world: World, f: Fighter, hand: HandSide, left: number): boolean {
  if (!f.holds[hand] && pickUp(world, f, hand)) return false;
  if (!f.holds[hand] && !punches(world, f, left)) { f.early[HAND_BUTTON[hand]] = left; return false; }
  beginStrike(f, hand);
  return true;
}
/** An empty hand, and nothing to take. Next to a weapon the button is not for punching, unless somebody is there. What was pressed a while ago only picks up. */
function punches(world: World, f: Fighter, left: number): boolean {
  if (left <= PICKUP.early - EARLY) return false;
  const near = RADIUS + FIST.reach + PICKUP.foe;
  return world.fighters.some((o) => o !== f && CAN[o.state].hit && !lies(o) && hypot(...wrapDelta(world, o.x - f.x, o.y - f.y)) < near) || !awaits(world, f);
}
function beginStrike(f: Fighter, hand: HandSide): void {
  enter(f, 'strike');
  f.hand = hand;
  f.phase = 'windup';
  f.combo = f.row > 0 ? f.combo + 1 : 0;
  f.row = ROW;
  f.struck = [];
}
function beginThrow(f: Fighter, hand: HandSide): void {
  f.early[THROW_BUTTON[hand]] = 0;
  enter(f, 'throw');
  f.hand = hand;
  f.phase = 'windup';
}
function beginRoll(world: World, f: Fighter, input: Input): void {
  const angle = input.moveX || input.moveY ? atan2(input.moveY, input.moveX) : f.angle;
  f.early.roll = 0;
  enter(f, 'roll');
  f.low = true;
  f.angle = angle;
  f.rollAgain = ROLL.time + ROLL.again;
  world.events.push({ type: 'roll', who: f.id, x: f.x, y: f.y });
}

/** How fast these feet go now. 0: they do not. */
function speedOf(f: Fighter): number {
  const [left, right] = f.holds, walk = Math.min(left ? WEAPONS[left].walk : WALK, right ? WEAPONS[right].walk : WALK);
  switch (f.state) {
    case 'free': return walk;
    case 'strike': return walk * SLOWED.strike;
    case 'throw': return walk * SLOWED.throw;
    case 'raise': return shieldIn(f, f.hand) ? WEAPONS[f.holds[f.hand]!].shield!.walk : walk * SLOWED.block;
    default: return 0;
  }
}
/** What is left of the speed for whoever goes this way and looks there: one curve through ahead, the side and backwards. x, y: a direction, at most 1 long. */
export function pace(angle: number, x: number, y: number): number {
  const far = hypot(x, y);
  if (!far) return 1;
  const ahead = (x * cos(angle) + y * sin(angle)) / far, { side, back } = ASKEW;
  return side + ((1 - back) / 2) * ahead + ((1 + back) / 2 - side) * ahead * ahead;
}
function turnOf(f: Fighter): number {
  switch (f.state) {
    case 'free': return TURN.free;
    case 'raise': return TURN.raise;
    case 'strike': case 'throw': return f.phase === 'windup' ? TURN.free : 0;
    default: return 0;
  }
}

function move(world: World, f: Fighter, input: Input): void {
  if (f.state === 'jump' || f.state === 'pin' || f.state === 'pinned') return;
  const looks = input.lookX || input.lookY, walks = input.moveX || input.moveY;
  const [lx, ly] = looks ? [input.lookX, input.lookY] : [input.moveX, input.moveY];
  if (looks || walks) {
    const most = turnOf(f) * STEP, turn = turnTo(f.angle, atan2(ly, lx));
    f.angle = turnTo(0, f.angle + Math.max(-most, Math.min(most, turn)));
  }
  // Whoever has nothing to look with looks where they walk, and only has to turn there
  const speed = speedOf(f) * (looks ? pace(f.angle, input.moveX, input.moveY) : 1);
  if (f.state === 'roll') {
    const v = (ROLL.far / ROLL.time) * (1.4 - (0.8 * f.time) / ROLL.time);
    f.vx = cos(f.angle) * v;
    f.vy = sin(f.angle) * v;
  } else {
    const far = Math.max(1, hypot(input.moveX, input.moveY));
    const dx = (input.moveX / far) * speed - f.vx, dy = (input.moveY / far) * speed - f.vy;
    const much = hypot(dx, dy), most = (speed ? GRIP.feet : GRIP.slide) * STEP, part = much > most ? most / much : 1;
    f.vx += dx * part;
    f.vy += dy * part;
  }
  place(world.arena, f, f.x + f.vx * STEP, f.y + f.vy * STEP);
  if (!speed) return;
  const before = Math.floor(f.walked / STRIDE);
  f.walked += hypot(f.vx, f.vy) * STEP;
  if (Math.floor(f.walked / STRIDE) > before) world.events.push({ type: 'step', who: f.id, x: f.x, y: f.y });
}

/** m/s in a direction */
export function push(f: Fighter, angle: number, speed: number): void {
  f.vx = cos(angle) * speed;
  f.vy = sin(angle) * speed;
}
