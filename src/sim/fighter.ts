/** What a gladiator does with their buttons: walk, turn, begin and end a state. Whom they hit stands in blows.ts. */
import { atan2, cos, hypot, sin } from './math';
import { ASKEW, EARLY, GETUP, GRIP, GUARD_ARC, LOWER, PICKUP, REST, ROLL, ROLL_UP, ROW, SLOWED, STEP, STILL_UP, STRIDE, THROW, TURN, WALK } from './numbers';
import { takes } from './hands';
import { beginJump, onTop, whileJumping } from './ground';
import { place, turnTo } from './space';
import { aim } from './stands';
import { throwIt } from './things';
import type { Button, Fighter, FighterState, HandSide, Input, StrikePhase, WeaponKind, World } from './types';
import { FIST, WEAPONS, type Strike } from './weapons';

/** What can be done in which state. act: strike, throw, roll, pick up, block. Whoever blocks can only throw, roll and jump. stands: others cannot walk through. aloft: what flies hits. */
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
/** Which hand strikes: the one with the weapon, else the one with the shield, else both fists in turn */
export const strikesWith = (f: Fighter, combo = f.combo): HandSide => (f.holds[1] || (!f.holds[0] && combo % 2) ? 1 : 0);
/** Which hand throws: the shield from behind it, else the weapon, else whatever there is. null: nothing */
export function throwsWith(f: Fighter, blocks: boolean): HandSide | null {
  const [left, right] = f.holds;
  if (blocks && left && WEAPONS[left].shield) return 0;
  if (right) return 1;
  return left ? 0 : null;
}
/** Which hand blocks: the left one with a shield, else the one with the weapon, else both fists are up */
export const blocksWith = (f: Fighter): HandSide => (f.holds[0] && WEAPONS[f.holds[0]].shield ? 0 : 1);
/** What somebody blocks with, and the whole angle it covers. null: they do not. */
export function guardOf(f: Fighter): { by: 'fists' | 'weapon' | 'shield'; arc: number } | null {
  if (f.state !== 'raise') return null;
  const kind = f.holds[f.hand], shield = kind && WEAPONS[kind].shield;
  return shield ? { by: 'shield', arc: shield.arc } : { by: kind ? 'weapon' : 'fists', arc: GUARD_ARC };
}

/** What is new in this step counts for a moment longer */
export function press(f: Fighter, input: Input): void {
  const { early, before } = f;
  const wait = (button: Button, lasts = EARLY): void => {
    if (input[button] && !before[button]) { early[button] = lasts; return; }
    // Whoever presses it behind the shield and then lowers that strikes as soon as it is down
    const waits = button === 'strike' && (input.block ? input.strike : f.lowers > 0);
    if (early[button] && !waits) early[button] = Math.max(0, early[button] - STEP);
  };
  wait('strike');
  wait('throw');
  wait('take', PICKUP.early);
  wait('roll');
  wait('jump');
  if (input.block && !before.block) { f.sharp = f.blocks >= REST; f.blocks = 0; } else f.blocks += STEP;
  if (input.take && !before.take) { f.fresh = f.held >= REST; f.held = 0; f.wants = true; } else f.held += STEP;
  if (!input.take && !early.take) f.wants = false;
}
/** What was pressed in this step, for the next one */
export function keep(before: Input, { moveX, moveY, lookX, lookY, strike, block, throw: throws, take, roll, jump }: Input): void {
  before.moveX = moveX; before.moveY = moveY; before.lookX = lookX; before.lookY = lookY;
  before.strike = strike; before.block = block; before.throw = throws; before.take = take; before.roll = roll; before.jump = jump;
}

/** One step of one gladiator */
export function act(world: World, f: Fighter, input: Input): void {
  f.time += STEP;
  f.rollAgain = Math.max(0, f.rollAgain - STEP);
  f.fistsFor = Math.max(0, f.fistsFor - STEP);
  f.lowers = Math.max(0, f.lowers - STEP);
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
  if (input.block) { f.lowers = 0; return; }
  if (guardOf(f)!.by === 'shield') {
    if (!f.lowers) f.lowers = LOWER;
    if (f.lowers > LOWER - STILL_UP) return;
  }
  enter(f, 'free');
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
  const throwing = f.early.throw ? throwsWith(f, input.block) : null;
  if (throwing !== null) { beginThrow(f, throwing); return; }
  // Nothing else goes with a block. What is pressed meanwhile waits, or runs out.
  if (input.block) { if (f.state !== 'raise') { enter(f, 'raise'); f.hand = blocksWith(f); } return; }
  if (f.wants) takes(world, f, input.take);
  if (f.early.strike && !f.lowers) beginStrike(f);
}
function beginStrike(f: Fighter): void {
  f.early.strike = 0;
  enter(f, 'strike');
  f.combo = f.row > 0 ? f.combo + 1 : 0;
  f.hand = strikesWith(f);
  f.phase = 'windup';
  f.row = ROW;
  f.struck = [];
}
function beginThrow(f: Fighter, hand: HandSide): void {
  f.early.throw = 0;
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
    case 'raise': return (f.holds[f.hand] && WEAPONS[f.holds[f.hand]!].shield?.walk) || walk * SLOWED.block;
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
    const much = hypot(dx, dy), most = (speed && f.state !== 'raise' ? GRIP.feet : GRIP.slide) * STEP, part = much > most ? most / much : 1;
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
