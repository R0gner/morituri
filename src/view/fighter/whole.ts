/** What the whole body does by the state of the rules: rolling, falling, lying, getting up, sitting on somebody, dying, rising, winning */
import { MathUtils, Quaternion } from 'three/webgpu';
import { numbers, WEAPONS, type Fighter, type HandSide, type WeaponKind } from '../../sim';
import { ARM, HEAD, turned } from './bones';
import { clipOf } from './clips';
import { MOVES } from './moves';
import { BELOW, BUTT, DIE_BACK, DIE_BELOW, DIE_FACE, DIE_SIDE, FALL_BACK, FALL_FACE, LEAP, LEAP_BUTT, LEAP_STAB, PUNCH, RISING, STAB, UP_BACK, UP_FACE } from './moves/body';
import { rollOf } from './moves/roll';
import { mainHand, winningOf, type Way } from './moves/winning';
import { mirrorArm, newPose, sample, turnOf, type Pose } from './pose';
import { cleared } from './room';
import type { Move } from './solve';

const { clamp, smoothstep } = MathUtils, around = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Seconds until whoever has landed on somebody looks at their head */
const TURNS_THERE = 0.6;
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
  private was = '';
  private face = false;                             // lies on it
  private dir = 0;                                  // how the body lies
  private death: Move = DIE_BACK;
  private side: HandSide = 1;
  private punches = 0;
  private jolt = 0;
  private sat = false;
  private rode = 0;                                // how they sat on somebody
  private lay = false;                             // came from the sand

  /** Before everything else. Whether something new begins. */
  notice(f: Fighter, turn: number, seconds: number, on: Whole | undefined, thrown = false): void {
    if (f.state !== this.was) this.enter(f, turn, thrown);
    if (f.punches > this.punches && f.state === 'pinned') this.jolt = 1;
    this.punches = f.punches;
    this.jolt = Math.max(0, this.jolt - seconds * 5);
    if (f.state === 'pin') this.under = on;
    this.last = this.sat && this.under?.was === 'dead' && this.under.punches >= numbers.PIN.kills && f.time < LAST;
    this.turn = this.looks(f, turn, on);
  }
  private looks(f: Fighter, turn: number, on: Whole | undefined): number {
    if (LIES.has(f.state)) return this.dir;
    if (f.state === 'getup' && !this.sat) return turn + around(this.dir - turn) * (1 - smoothstep(f.time, 0, f.lasts));
    if (this.last) return this.under!.headed;
    if (f.state === 'pin' && on) return this.rode = turn + around(on.headed - turn) * smoothstep(f.time, 0, TURNS_THERE);
    // Whoever sat on somebody turns around while they get up
    if (f.state === 'getup') return turn + around(this.rode - turn) * (1 - smoothstep(f.time, 0, Math.min(f.lasts, 0.3)));
    return turn;
  }
  private enter(f: Fighter, turn: number, thrown: boolean): void {
    const lay = LIES.has(this.was), sat = this.was === 'pin';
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
      case 'down': case 'missed': return this.lies(out, time);
      case 'pinned': return this.below(out, time);
      case 'dead': return play(out, this.death, this.death === FALL_FACE ? 1 : time, this.side);
      case 'getup': return this.sat ? this.finish(out, f, time) : play(out, this.face ? UP_FACE : UP_BACK, (time / f.lasts) * UP_BACK.length);
      case 'jump': return play(out, leapOf(f), (time / f.lasts) * LEAP.length * 0.5, f.hand);
      case 'pin': return this.punch(out, f, time);
      case 'rising': return play(out, RISING, time);
      case 'free': return wins ? this.win(out, f, wins) : null;
      default: return null;
    }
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
  /** Out of breath, and they try to move */
  private lies(out: Pose, time: number): HandSide {
    play(out, this.face ? FALL_FACE : FALL_BACK, time);
    const much = smoothstep(time, 0.4, 0.8), breath = Math.sin(time * 9) * much;
    nudge(out, 2, 0, -3 * breath);
    nudge(out, HEAD, 9 * Math.sin(time * 5) * much, 4 * breath);
    nudge(out, ARM[0] + 2, 0, 8 * Math.sin(time * 7) * much);
    nudge(out, ARM[1] + 2, 0, 8 * Math.sin(time * 6 + 2) * much);
    return 1;
  }
  private below(out: Pose, time: number): HandSide {
    sample(out, clipOf(BELOW), time % BELOW.length);
    const way = this.punches % 2 ? 1 : -1;
    nudge(out, HEAD, way * 34 * this.jolt, -14 * this.jolt);
    nudge(out, 2, way * 8 * this.jolt, 10 * this.jolt);
    return 1;
  }
  private finish(out: Pose, f: Fighter, time: number): HandSide | null { return this.last ? play(out, blowOf(f), time, f.hand) : null; }
  /** `lasts` is when the next one is possible, so the last one was so long before. Before the first one the fist waits. */
  private punch(out: Pose, f: Fighter, time: number): HandSide {
    const since = time - (f.lasts - numbers.PIN.every), first = f.lasts <= numbers.PIN.every + 0.001;
    return play(out, blowOf(f), first ? PUNCH.length : clamp(since, 0, PUNCH.length), f.hand);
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
const both = new Map<string, Move>();
/** The same with the second hand on the handle, if it is a weapon for two */
function withBoth(move: Move, kind: WeaponKind | null): Move {
  const second = kind && MOVES[kind].second;
  if (!second) return move;
  const key = `${[STAB, BUTT, LEAP_STAB, LEAP_BUTT].indexOf(move)} ${kind}`, there = both.get(key);
  if (there) return there;
  const made: Move = { ...move, left: undefined, tilt: MOVES[kind].tilt, second: { below: second.below, elbow: [[0, [-0.8, -0.3, -0.4]]] } };
  both.set(key, made);
  return made;
}
function blowOf(f: Fighter): Move {
  const kind = f.holds[f.hand];
  if (!kind || WEAPONS[kind].strike.effect !== 'kill') return PUNCH;
  // Whatever is on a long pole is too long for that: the other end
  return withBoth(WEAPONS[kind].hands === 2 && MOVES[kind].leads ? BUTT : STAB, kind);
}
function leapOf(f: Fighter): Move {
  const kind = f.holds[f.hand];
  if (!kind || WEAPONS[kind].strike.effect !== 'kill') return LEAP;
  return withBoth(WEAPONS[kind].hands === 2 && MOVES[kind].leads ? LEAP_BUTT : LEAP_STAB, kind);
}
/** holds: what is in the hand that does it, and in the other one */
function play(out: Pose, move: Move, time: number, hand: HandSide = 1, holds: readonly [WeaponKind | null, WeaponKind | null] | null = null, again = Infinity): HandSide {
  sample(out, holds ? cleared(clipOf(move), [holds[1], holds[0]], null, again) : clipOf(move), time, hand);
  return hand;
}
