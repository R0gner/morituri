/**
 * The last seconds belong to the winner. When it is decided the rules let nobody move any more, so where the winner goes and what they
 * do is only in the picture, in real time and not in the slow one of the last kill: which way (fighter/moves/winning.ts), a few steps to
 * whoever lies there, and where the camera looks.
 *
 * Which one it is comes from the seed of the match and the number of the round, so everybody sees the same. Never the same twice in a
 * row for the same person. At the end of the match it begins with a jump, and goes on with a slow turn around to all stands.
 */
import { MathUtils } from 'three/webgpu';
import { numbers, wrapDeltaIn, type Arena, type Fighter, type Frame, type World } from '../sim';
import { shotFor, stands, type Eye } from './camera';
import { BOOT, JOY, waysWith, type Way, type Wins } from './fighter';

/** Seconds after the last kill: the winner begins, the camera is allowed to go back up. The next round needs it up there. */
export const TRIUMPH = { from: 1.3, until: 3.55 };
/** Whoever lies no further away than that is walked to, so quickly, in metres per second */
const NEAR = 3.4, WALKS = 2.7;
/** Radians per second */
const TURNS = 6, AROUND = 0.9;
/** At the end of the match: so long at the front, then around */
const SHOWS = 4;
const { clamp, smoothstep } = MathUtils, BUSY = new Set<Fighter['state']>(['free', 'strike', 'throw', 'getup', 'raise']);
const to = (from: number, angle: number): number => Math.atan2(Math.sin(angle - from), Math.cos(angle - from));

interface Pose { x: number; y: number; angle: number }
interface Place { x: number; z: number }

/** Mixed so that numbers next to each other give something quite different */
export function chosen(seed: number, person: string, ways: readonly Way[], last: Way | undefined): Way {
  const left = ways.filter((w) => w !== last);
  let h = seed | 0;
  for (const c of person) h = Math.imul(h ^ c.charCodeAt(0), 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (left.length ? left : ways)[(h >>> 0) % (left.length || ways.length)]!;
}
/** Can somebody walk straight from a to b? */
export function clear(arena: Arena, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.2);
  for (let i = 1; i <= n; i++) if (stands(arena, a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, -numbers.RADIUS, -numbers.RADIUS)) return false;
  return true;
}

export class Triumph {
  /** What everybody did the last time */
  private readonly before = new Map<string, Way>();
  private who = -1;
  private way: Way = 'sky';
  private match = false;
  private over = 0;
  private since = 0;                                // seconds since the winner began, and since they are where they want to be
  private there = -1;
  private at: Pose = { x: 0, y: 0, angle: 0 };
  private walked = 0;
  private speed = 0;
  private real = 0;

  begin(): void { this.who = -1; this.over = 0; }

  /** Before the figures are drawn. chestOf: where somebody's chest is in the picture. held: where they are drawn otherwise. */
  next({ world, seconds, end }: Frame, victim: number | undefined, held: (who: number) => Pose, chestOf: (who: number) => Place & { y: number }, eye: Eye): void {
    if (world.phase !== 'over' || world.winner < 0) return;
    this.real = seconds;
    this.over += seconds;
    const f = world.fighters[world.winner]!, { arena } = world, loser = victim === undefined || victim === f.id ? undefined : world.fighters[victim];
    if (this.who < 0) {
      if (this.over < TRIUMPH.from || !BUSY.has(f.state)) return;
      this.start(world, f, held(f.id), loser, end, eye);
    }
    this.since += seconds;
    this.speed = 0;
    if (this.way === 'boot' && loser) {
      const chest = chestOf(loser.id), [dx, dy] = wrapDeltaIn(arena, chest.x + arena.width / 2 - this.at.x, chest.z + arena.height / 2 - this.at.y);
      eye.follow(this.at.x + dx * 0.45 - arena.width / 2, this.at.y + dy * 0.45 - arena.height / 2);
    }
    const begins = this.match ? JOY : 0;
    if (this.since < begins) return;
    if (this.way === 'boot' && loser) this.walk(arena, chestOf(loser.id), seconds);
    else {
      if (this.there < 0) this.there = 0; else this.there += seconds;
      const around = this.match && this.there > SHOWS;
      if (around) this.at.angle += AROUND * seconds; else this.turn(eye.faces + 0.3, seconds);
    }
  }
  private start(world: World, f: Fighter, at: Pose, loser: Fighter | undefined, end: Frame['end'], eye: Eye): void {
    const { arena } = world, half = { x: arena.width / 2, z: arena.height / 2 };
    this.who = f.id;
    this.since = this.walked = 0;
    this.there = -1;
    this.at = { ...at };
    this.match = !!end?.match;
    const [dx, dy] = loser ? wrapDeltaIn(arena, loser.x - at.x, loser.y - at.y) : [9, 9], body = { x: at.x + dx, y: at.y + dy }, far = Math.hypot(dx, dy);
    const reachable = far < NEAR && !stands(arena, body.x, body.y, 0, 0) && clear(arena, at, { x: at.x + dx * 0.75, y: at.y + dy * 0.75 });
    this.way = chosen(end?.seed ?? 0, f.person, waysWith(f.holds, reachable), this.before.get(f.person));
    this.before.set(f.person, this.way);
    const boot = this.way === 'boot', x = (boot ? body.x - (dx / (far || 1)) * 0.3 : at.x) - half.x, z = (boot ? body.y - (dy / (far || 1)) * 0.3 : at.y) - half.z;
    eye.glide(shotFor(arena, x, z, eye.round, boot ? Math.atan2(dy, dx) : null));
  }
  private turn(angle: number, seconds: number): void { this.at.angle += clamp(to(this.at.angle, angle), -TURNS * seconds, TURNS * seconds); }

  /** To the side of the chest, and the foot goes on it when it lies there */
  private walk(arena: Arena, chest: Place & { y: number }, seconds: number): void {
    const cx = chest.x + arena.width / 2, cy = chest.z + arena.height / 2, [dx, dy] = wrapDeltaIn(arena, cx - this.at.x, cy - this.at.y), far = Math.hypot(dx, dy) || 1, left = far - BOOT.far;
    this.turn(Math.atan2(dy, dx), seconds);
    if (this.there >= 0) { this.there += seconds; return; }
    const step = clamp(left, -WALKS * 0.5 * seconds, Math.min(WALKS, 0.6 + Math.max(0, left) * 5) * seconds);
    this.at.x += (dx / far) * step;
    this.at.y += (dy / far) * step;
    this.walked += Math.abs(step);
    this.speed = seconds ? step / seconds : 0;
    if (Math.abs(left) < 0.03 && chest.y < 0.45) this.there = 0;
  }

  /** How the winner is drawn, null: as the rules have them */
  shown(f: Fighter): { f: Fighter; at: Pose; wins: Wins | null; seconds: number } | null {
    if (f.id !== this.who) return null;
    const c = Math.cos(this.at.angle), s = Math.sin(this.at.angle), v = this.speed, seconds = this.real;
    return { f: { ...f, state: 'free', phase: null, time: this.since, vx: c * v, vy: s * v, walked: f.walked + this.walked }, at: this.at, wins: this.wins(), seconds };
  }
  private wins(): Wins | null {
    if (this.match && this.since < JOY) return { way: 'joy', since: this.since };
    return this.there < 0 ? null : { way: this.way, since: this.there };
  }
  /** How far the winner has been moved to the side of the picture, for the menu at the end of a match */
  get aside(): number { return this.match && this.who >= 0 ? smoothstep(this.over, 2.2, 3.2) : 0; }
  /** Stays down there until the next match begins */
  get stays(): boolean { return this.match && this.who >= 0; }
}
