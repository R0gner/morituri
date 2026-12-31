/** What the whole body does by the state of the rules: rolling, falling, lying, getting up, sitting on somebody, dying, rising, winning */
import { MathUtils, Quaternion } from 'three/webgpu';
import { numbers, WEAPONS, type Fighter, type HandSide, type WeaponKind } from '../../sim';
import { HEAD, turned } from './bones';
import { clipOf } from './clips';
import { MOVES } from './moves';
import { BELOW, BUTT, DIE_BACK, DIE_BELOW, DIE_FACE, DIE_SIDE, FALL_FACE, PUNCH, RISING, STAB, UP_BACK, UP_FACE } from './moves/body';
import { CRUSHED, diveOf, DOWN_BACK, DOWN_FACE, GETS_OFF, LAND, LAND_BUTT, LAND_STAB, flatOf, offOf } from './moves/ground';
import { rollOf } from './moves/roll';
import { mainHand, winningOf, type Way } from './moves/winning';
import { FEET, FOOT, mirrorArm, newPose, sample, turnOf, type Pose } from './pose';
import { cleared } from './room';
import type { Move } from './solve';

const { clamp, smoothstep } = MathUtils, around = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Seconds until whoever has landed on somebody looks at their head */
const TURNS_THERE = 0.32;
const LIES = new Set(['down', 'missed', 'pinned', 'dead']), q = new Quaternion(), half = newPose();
/** Turns one joint a little further, in degrees */
const nudge = (p: Pose, joint: number, yaw: number, pitch: number): void => { const i = turnOf(joint); q.fromArray(p, i).multiply(turned(yaw, pitch, 0)).toArray(p, i); };

/** How somebody wins, and for how long already: seconds, real ones. joy: the jump before it. */
export interface Wins { way: Way | 'joy'; since: number }

export class Whole {
  /** Where the body looks, in the arena. Whoever lies stays as they fell, whoever sits on somebody looks at their head. */
  turn = 0;
  /** The head of whoever lies is there, seen from their hip */
  headed = 0;
  /** The rules let go at once when somebody below dies: the blow that did it is still played */
  last = false;
  /** Face down, somebody jumps on them and turns them on their back */
  turnsOver = false;
  private under: Whole | undefined;
  private sitsOn = -1;
  private was = '';
  private face = false;                             // lies on it
  private dir = 0;                                  // how the body lies
  private death: Move = DIE_BACK;
  private side: HandSide = 1;
  private punches = 0;
  private jolt = 0;
  private sat = false;
  private swings = 0;                              // how far they turn on them, 1: all around
  private rode = 0;                                // how they sat on somebody
  private missed = false;                          // threw themselves there, with everything still in their hands
  private lay = false;                             // came from the sand

  /** Before everything else. Whether something new begins. time: how long they are in their state in this picture, which is less than in the last step. */
  notice(f: Fighter, time: number, turn: number, seconds: number, on: Whole | undefined, thrown = false, seen?: readonly Fighter[]): void {
    if (f.state !== this.was) this.enter(f, turn, thrown);
    if (f.punches > this.punches && f.state === 'pinned') this.jolt = 1;
    this.punches = f.punches;
    this.jolt = Math.max(0, this.jolt - seconds * 5);
    if (f.state === 'pin') { this.under = on; this.sitsOn = f.other; }
    // Their figure may be drawn after this one, and still be alive then
    const dies = (seen?.[this.sitsOn]?.state ?? this.under?.was) === 'dead';
    this.last = this.sat && dies && !!this.under && (seen?.[this.sitsOn]?.punches ?? this.under.punches) >= numbers.PIN.kills && time < LAST;
    this.turn = this.looks(f, time, turn, on);
  }
  private looks(f: Fighter, time: number, turn: number, on: Whole | undefined): number {
    if (LIES.has(f.state)) return this.dir;
    if (f.state === 'getup' && !this.sat) return turn + around(this.dir - turn) * (1 - smoothstep(time, 0, f.lasts));
    if (this.last) return this.under!.headed;
    if (f.state === 'pin' && on && time < TURNS_THERE / 4) this.swings = Math.abs(around(on.headed - turn)) / Math.PI;
    if (f.state === 'pin' && on) return this.rode = turn + around(on.headed - turn) * smoothstep(time, 0, TURNS_THERE);
    // Whoever sat on somebody turns around while they get up
    if (f.state === 'getup') return turn + around(this.rode - turn) * (1 - smoothstep(time, 0, Math.min(f.lasts, 0.3)));
    return turn;
  }
  private enter(f: Fighter, turn: number, thrown: boolean): void {
    const lay = LIES.has(this.was), sat = this.was === 'pin';
    this.missed = f.state === 'missed' || (f.state === 'getup' && this.was === 'missed');
    this.was = f.state;
    this.lay = lay;
    this.sat = f.state === 'getup' && sat;
    this.turnsOver = f.state === 'pinned' && this.face;
    if (this.turnsOver) {          // turned over on the back, the head stays where it is
      this.face = false;
      this.dir += Math.PI;
    }
    if (!LIES.has(f.state)) return;
    if (!lay) this.fall(f, turn, thrown);
    if (lay && f.state === 'dead') this.death = this.face ? FALL_FACE : DIE_BELOW;
    this.headed = this.dir + (this.face ? 0 : Math.PI);
  }
  /** Along the push, on the back or on the face, whatever is nearer. With something thrown in them always so: whoever spins to the side would lie on it. */
  private fall(f: Fighter, turn: number, thrown: boolean): void {
    if (f.state === 'missed') { this.face = true; this.dir = turn; return; }
    const c = Math.cos(turn), s = Math.sin(turn), right = f.vx * c - f.vy * s, fore = -f.vx * s - f.vy * c;
    this.face = fore > 0.01;
    this.dir = turn + (this.face ? Math.atan2(-right, fore) : Math.atan2(right, -fore || 0.001));
    this.death = this.face ? DIE_FACE : DIE_BACK;
    this.side = 1;
    if (f.state !== 'dead' || thrown || Math.abs(right) < Math.abs(fore) * 1.4) return;
    this.death = DIE_SIDE;
    this.side = right > 0 ? 0 : 1;
    this.dir = turn;
  }

  /** The pose of this moment into out. Gives the hand that does it, or null: nothing of this kind. */
  pose(out: Pose, f: Fighter, time: number, wins: Wins | null): HandSide | null {
    switch (f.state) {
      case 'roll': return this.roll(out, f, time);
      case 'down': return this.lies(out, time);
      case 'missed': return this.flat(out, f, time, false);
      case 'pinned': return this.below(out, time);
      case 'dead': return play(out, this.death, this.death === FALL_FACE ? 1 : time, this.side);
      case 'getup': return this.sat ? this.finish(out, f, time) : this.missed ? this.flat(out, f, (time / f.lasts) * UP_FACE.length, true) : play(out, this.face ? UP_FACE : UP_BACK, (time / f.lasts) * UP_BACK.length);
      case 'jump': return play(out, withBoth(diveOf(f.holds[f.hand]), f.holds[f.hand]), time, f.hand);
      case 'pin': return this.punch(out, f, time);
      case 'rising': return play(out, RISING, time);
      case 'free': return wins ? this.win(out, f, wins) : null;
      default: return null;
    }
  }
  /** On the belly with whatever is held. Each hand lays down its own. */
  private flat(out: Pose, { holds: [left, right] }: Fighter, time: number, up: boolean): HandSide {
    const one = flatOf(right, up), two = left && left === right && WEAPONS[left].hands === 2;
    sample(out, clipOf(two ? withBoth(one, right) : one), time);
    if (two || !left) return 1;
    sample(half, clipOf(flatOf(left, up)), time);
    mirrorArm(out, half, 1);
    return 1;
  }
  private roll(out: Pose, f: Fighter, now: number): HandSide {
    // Whoever lies on the sand already does not dive first
    const [left, right] = f.holds, begins = this.lay ? LOW : 0, time = begins + now * (1 - begins / numbers.ROLL.time);
    sample(out, clipOf(rollOf(right, false)), time);
    if (left && left === right && WEAPONS[left].hands === 2) return 1;
    sample(half, clipOf(rollOf(left, !!right)), time);
    mirrorArm(out, half, 1);
    return 1;
  }
  /** Out of breath, and they try to get up */
  private lies(out: Pose, time: number): HandSide {
    play(out, this.face ? DOWN_FACE : DOWN_BACK, time);
    const much = smoothstep(time, 0.4, 0.8), breath = Math.sin(time * 9) * much;
    nudge(out, 2, 0, -3 * breath);
    nudge(out, HEAD, 4 * Math.sin(time * 5) * much, 4 * breath);
    return 1;
  }
  private below(out: Pose, time: number): HandSide {
    if (time < CRUSHED.length) sample(out, clipOf(CRUSHED), time);
    else sample(out, clipOf(BELOW), (time - CRUSHED.length) % BELOW.length);
    const way = this.punches % 2 ? 1 : -1;
    nudge(out, HEAD, way * 34 * this.jolt, -14 * this.jolt);
    nudge(out, 2, way * 8 * this.jolt, 10 * this.jolt);
    return 1;
  }
  /** The last blow is seen to its end, then off them */
  private finish(out: Pose, f: Fighter, time: number): HandSide {
    if (this.last) return play(out, blowOf(f), time, f.hand);
    const began = this.under?.was === 'dead' ? LAST : 0;
    return play(out, withBoth(offOf(f.holds[f.hand]), f.holds[f.hand]), (Math.max(0, time - began) / (f.lasts - began)) * GETS_OFF.length, f.hand);
  }
  /** `lasts` is when the next one is possible, so the last one was so long before. Before the first one they land and raise the fist. */
  private punch(out: Pose, f: Fighter, time: number): HandSide {
    const since = time - (f.lasts - numbers.PIN.every), first = f.lasts <= numbers.PIN.every + 0.001;
    if (first) {
      play(out, withBlade(f, [LAND, LAND_STAB, LAND_BUTT]), time, f.hand);
      // Whoever comes from their head turns around on them, one knee after the other in the air
      for (const side of [0, 1]) out[FEET + side * FOOT + 1]! += this.swings * 0.1 * Math.sin(Math.PI * clamp((time - side * 0.04) / TURNS_THERE, 0, 1));
      return f.hand;
    }
    return play(out, blowOf(f), clamp(since, 0, PUNCH.length), f.hand);
  }
  private win(out: Pose, f: Fighter, { way, since }: Wins): HandSide {
    const side = mainHand(f.holds), { move, again } = winningOf(way, f.holds[side], f.holds[side ? 0 : 1]);
    return play(out, move, since < move.length || again >= move.length ? since : again + ((since - again) % (move.length - again)), side, [f.holds[side], f.holds[side ? 0 : 1]], again);
  }
}
/** Seconds after which a roll is lowest */
const LOW = 0.16;
/** So long the last blow is seen, in seconds */
const LAST = 0.17;
const both = new Map<Move, Map<WeaponKind, Move>>();
/** The same with the second hand on the handle, if it is a weapon for two */
function withBoth(move: Move, kind: WeaponKind | null): Move {
  const second = kind && MOVES[kind].second;
  if (!second) return move;
  const known = both.get(move) ?? new Map<WeaponKind, Move>(), there = known.get(kind);
  if (there) return there;
  const made: Move = { ...move, left: undefined, tilt: MOVES[kind].tilt, second: { below: second.below, elbow: move.second?.elbow ?? [[0, MOVES[kind].leads ? [-0.66, -0.06, -0.75] : [-0.38, -0.58, -0.72]]] } };
  both.set(move, known.set(kind, made));
  return made;
}
const blowOf = (f: Fighter): Move => withBlade(f, [PUNCH, STAB, BUTT]);
/** The same with nothing sharp in the hand, with a blade, and with a long pole, which is too long for that: its other end */
function withBlade(f: Fighter, [fist, blade, pole]: readonly [Move, Move, Move]): Move {
  const kind = f.holds[f.hand];
  if (!kind || WEAPONS[kind].strike.effect !== 'kill') return fist;
  return withBoth(WEAPONS[kind].hands === 2 && MOVES[kind].leads ? pole : blade, kind);
}
/** holds: what is in the hand that does it, and in the other one */
function play(out: Pose, move: Move, time: number, hand: HandSide = 1, holds: readonly [WeaponKind | null, WeaponKind | null] | null = null, again = Infinity): HandSide {
  sample(out, holds ? cleared(clipOf(move), [holds[1], holds[0]], null, again) : clipOf(move), time, hand);
  return hand;
}
