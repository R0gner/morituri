/**
 * Sounds for the winner's celebration in the last seconds of a round or match.
 * Mirrors the exact deterministic selection and movement timings of src/view/triumph.ts
 * and src/view/fighter/moves/winning.ts using Frame.end and Frame.seconds, so picture and
 * sound stay aligned in slow motion and online, and every cue plays once per round.
 */
import { WEAPONS, numbers, wrapDeltaIn, type Arena, type Fighter, type Frame, type WeaponKind, type World } from '../sim';
import { panOf, type CrowdCue, type SoundTrigger } from './events';
import { WEAPON_AUDIO } from './materials';

export type WinWay = 'sky' | 'clang' | 'boot' | 'roar';

/** Exact timing constants mirrored from src/view/triumph.ts and src/view/fighter/moves/winning.ts. */
export const WIN_TIMES = {
  from: 1.3,
  joy: 1.15,
  joyLand: 0.84,
  sky: 0.6,
  beats: [0.5, 0.86, 1.22] as const,
  bootLands: 0.42,
  roar: 0.7,
} as const;

const NEAR = 3.4;
const WALKS = 2.7;
const BOOT_FAR = 0.6;
const BUSY = new Set<Fighter['state']>(['free', 'strike', 'throw', 'getup', 'raise']);
const WAYS: readonly WinWay[] = ['sky', 'clang', 'boot', 'roar'];

const isShield = (kind: WeaponKind | null): boolean => !!kind && !!WEAPONS[kind].shield;
const isTwo = (kind: WeaponKind | null): boolean => !!kind && WEAPONS[kind].hands === 2;

/** Matches src/view/fighter/moves/winning.ts `waysWith`. */
export function winWaysWith(
  [a, b]: readonly [WeaponKind | null, WeaponKind | null],
  reachable: boolean,
): WinWay[] {
  const full = !!a && !!b && !isTwo(a) && a !== 'stone' && b !== 'stone' && !(isShield(a) && isShield(b));
  const shield = isShield(a) || isShield(b);
  return WAYS.filter((way) => ({ sky: true, clang: full, boot: reachable, roar: !full || !shield })[way]);
}

/** Matches src/view/fighter/moves/winning.ts `mainHand`. */
export function winMainHand([a, b]: readonly [WeaponKind | null, WeaponKind | null]): 0 | 1 {
  return (a && !isShield(a) && (!b || isShield(b))) || (!a && isShield(b)) ? 0 : 1;
}

/** Matches src/view/triumph.ts `chosen` hash verbatim so picture and sound always pick the same way. */
export function winChosen(seed: number, person: string, ways: readonly WinWay[], last: WinWay | undefined): WinWay {
  const left = ways.filter((w) => w !== last);
  let h = seed | 0;
  for (const c of person) h = Math.imul(h ^ c.charCodeAt(0), 0x5bd1e995);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  return (left.length ? left : ways)[(h >>> 0) % (left.length || ways.length)]!;
}

/** Matches src/view/camera.ts `stands`. */
function blocked(arena: Arena, x: number, y: number, outX: number, outY: number): boolean {
  return (
    x < -outX ||
    y < -outY ||
    x > arena.width + outX ||
    y > arena.height + outY ||
    arena.walls.some((w) => x > w.x - 0.3 && x < w.x + w.width + 0.3 && y > w.y - 0.3 && y < w.y + w.height + 0.3) ||
    arena.columns.some((c) => Math.hypot(x - c.x, y - c.y) < c.radius + 0.25)
  );
}

/** Matches src/view/triumph.ts `clear`. */
function clearPath(arena: Arena, a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.2);
  for (let i = 1; i <= n; i++) {
    const px = a.x + ((b.x - a.x) * i) / n;
    const py = a.y + ((b.y - a.y) * i) / n;
    if (blocked(arena, px, py, -numbers.RADIUS, -numbers.RADIUS)) return false;
  }
  return true;
}

export interface TriumphOutcome {
  triggers: SoundTrigger[];
  crowd?: CrowdCue;
}

const BEAT_FORCES = [0.76, 0.92, 1.26] as const;
const BEAT_TRIMS = [-1.5, 0, 2.0] as const;
const BEAT_GAINS = [0.88, 0.95, 1.05] as const;

export class TriumphSound {
  private readonly before = new Map<string, WinWay>();
  private victim: number | undefined = undefined;
  private who = -1;
  private way: WinWay = 'sky';
  private match = false;
  private over = 0;
  private since = 0;
  private there = -1;
  private pos = { x: 0, y: 0 };
  private fired = new Set<string>();

  /** Reset round state; keeps per-person `before` history across rounds like src/view/triumph.ts. */
  begin(): void {
    this.victim = undefined;
    this.who = -1;
    this.over = 0;
    this.since = 0;
    this.there = -1;
    this.fired.clear();
  }

  /** Advance triumph audio state from a frame and return any cues that cross their threshold now. */
  next(frame: Frame): TriumphOutcome {
    const { world, seconds, events, soon = [], end } = frame;
    for (const e of soon) if (e.type === 'death') this.victim = e.who;
    for (const e of events) if (e.type === 'death') this.victim = e.who;

    if (world.phase !== 'over' || world.winner < 0) return { triggers: [] };
    this.over += seconds;
    const winner = world.fighters[world.winner];
    if (!winner) return { triggers: [] };
    const loser = this.victim === undefined || this.victim === winner.id ? undefined : world.fighters[this.victim];

    if (this.who < 0) {
      if (this.over < WIN_TIMES.from || !BUSY.has(winner.state)) return { triggers: [] };
      this.start(world, winner, loser, end);
    }

    this.since += seconds;
    const triggers: SoundTrigger[] = [];
    let crowd: CrowdCue | undefined;
    const pan = panOf(this.pos.x, world.arena.width);

    if (this.match && this.since >= WIN_TIMES.joyLand && !this.fired.has('joyLand')) {
      this.fired.add('joyLand');
      triggers.push({
        recipe: 'winBoot',
        cacheKey: 'winBoot:joy',
        params: { material: 'sand', secondary: 'flesh', weight: 0.45, force: 0.65 },
        pan,
        gain: 0.55,
        realTime: true,
      });
    }

    const begins = this.match ? WIN_TIMES.joy : 0;
    if (this.since < begins) return { triggers, crowd };

    if (this.way === 'boot' && loser) {
      this.walkTo(world.arena, loser, seconds);
    } else {
      this.there = this.there < 0 ? 0 : this.there + seconds;
    }

    if (this.there < 0) return { triggers, crowd };

    const cue = this.cueFor(winner, pan);
    triggers.push(...cue.triggers);
    if (cue.crowd) crowd = cue.crowd;
    return { triggers, crowd };
  }

  get currentWay(): WinWay | null {
    return this.who < 0 ? null : this.way;
  }

  private start(world: World, winner: Fighter, loser: Fighter | undefined, end: Frame['end']): void {
    const { arena } = world;
    this.who = winner.id;
    this.since = 0;
    this.there = -1;
    this.pos = { x: winner.x, y: winner.y };
    this.match = !!end?.match;
    this.fired.clear();

    const [dx, dy] = loser ? wrapDeltaIn(arena, loser.x - winner.x, loser.y - winner.y) : [9, 9];
    const body = { x: winner.x + dx, y: winner.y + dy };
    const far = Math.hypot(dx, dy);
    const reachable =
      far < NEAR &&
      !blocked(arena, body.x, body.y, 0, 0) &&
      clearPath(arena, winner, { x: winner.x + dx * 0.75, y: winner.y + dy * 0.75 });

    this.way = winChosen(end?.seed ?? 0, winner.person, winWaysWith(winner.holds, reachable), this.before.get(winner.person));
    this.before.set(winner.person, this.way);
  }

  private walkTo(arena: Arena, loser: Fighter, seconds: number): void {
    if (this.there >= 0) {
      this.there += seconds;
      return;
    }
    const [dx, dy] = wrapDeltaIn(arena, loser.x - this.pos.x, loser.y - this.pos.y);
    const far = Math.hypot(dx, dy) || 1;
    const left = far - BOOT_FAR;
    const step = Math.max(-WALKS * 0.5 * seconds, Math.min(Math.min(WALKS, 0.6 + Math.max(0, left) * 5) * seconds, left));
    this.pos.x += (dx / far) * step;
    this.pos.y += (dy / far) * step;
    if (Math.abs(left) < 0.03) this.there = 0;
  }

  private cueFor(winner: Fighter, pan: number): TriumphOutcome {
    const swell: CrowdCue = this.match ? 'matchWin' : 'winSwell';
    const mainIdx = winMainHand(winner.holds);
    const mainKind = winner.holds[mainIdx] ?? 'fist';
    const otherKind = winner.holds[1 - mainIdx] ?? 'fist';
    const mainAudio = WEAPON_AUDIO[mainKind];
    const otherAudio = WEAPON_AUDIO[otherKind];

    switch (this.way) {
      case 'clang': {
        const triggers: SoundTrigger[] = [];
        let crowd: CrowdCue | undefined;
        for (let i = 0; i < WIN_TIMES.beats.length; i++) {
          const id = `beat:${i}`;
          if (this.there < WIN_TIMES.beats[i]! || this.fired.has(id)) continue;
          this.fired.add(id);
          const strong = i === 2;
          const pairKey = mainAudio.material <= otherAudio.material
            ? `${mainAudio.material}:${otherAudio.material}`
            : `${otherAudio.material}:${mainAudio.material}`;
          triggers.push({
            recipe: 'winClang',
            cacheKey: `winClang:${pairKey}:${i}`,
            params: {
              material: mainAudio.material,
              secondary: otherAudio.material,
              weight: (mainAudio.weight + otherAudio.weight) * 0.5,
              force: BEAT_FORCES[i]!,
              weapon: mainKind,
              flag: strong,
              trimDb: BEAT_TRIMS[i]!,
            },
            pan,
            gain: BEAT_GAINS[i]!,
            realTime: true,
          });
          if (strong) crowd = swell;
        }
        return { triggers, crowd };
      }

      case 'sky': {
        if (this.there < WIN_TIMES.sky || this.fired.has('sky')) return { triggers: [] };
        this.fired.add('sky');
        return {
          triggers: [
            {
              recipe: 'winSky',
              cacheKey: `winSky:${mainKind}`,
              params: {
                material: mainAudio.material,
                secondary: mainAudio.secondary,
                weight: mainAudio.weight,
                force: 1.0,
                weapon: mainKind,
              },
              pan,
              gain: 1,
              realTime: true,
            },
          ],
          crowd: swell,
        };
      }

      case 'boot': {
        if (this.there < WIN_TIMES.bootLands || this.fired.has('boot')) return { triggers: [] };
        this.fired.add('boot');
        return {
          triggers: [
            {
              recipe: 'winBoot',
              cacheKey: 'winBoot:step',
              params: { material: 'sand', secondary: 'flesh', weight: 0.75, force: 1.0 },
              pan,
              gain: 1,
              realTime: true,
            },
          ],
          crowd: swell,
        };
      }

      case 'roar': {
        if (this.there < WIN_TIMES.roar || this.fired.has('roar')) return { triggers: [] };
        this.fired.add('roar');
        return {
          triggers: [
            {
              recipe: 'winRoar',
              cacheKey: `winRoar:${mainAudio.material}`,
              params: {
                material: mainAudio.material,
                weight: mainAudio.weight,
                force: 1.0,
                weapon: mainKind,
              },
              pan,
              gain: 0.9,
              realTime: true,
            },
          ],
          crowd: swell,
        };
      }
    }
  }
}
