/**
 * Blows from finished files. A file has the air before the hit and the hit in one, and says when it lands (`hitAt`). Picture and sound are at the same
 * moment that way: the air begins while the arm still swings back, just so long before that it ends when the weapon arrives, and the hit
 * itself waits for the event. Whoever misses only hears the air, and a shield in the way rings itself.
 */
import { numbers, strikeOf, type Frame, type GameEvent, type WeaponKind, type World } from '../sim';
import { panOf } from './events';
import { gainTo, type Ready, type Recordings } from './files';
import type { Level } from './recipes';

/** How quickly it is played: a heavy blade is lower */
const BLADES: Partial<Record<WeaponKind | 'fist', number>> = { sword: 1, axe: 0.95, greatsword: 0.86, halberd: 0.86 };
/** dB, against LEVELS in recipes.ts */
const LOUD = { blow: -12, metalWood: -13.5 };
/** Seconds from the beginning of the active time until the weapon is seen there, see landing.ts */
const THERE = 2 * numbers.STEP;
/** Less air than that is none: then the drawn swing stays */
const LEAST = 0.02;

/** What is played of a file: from which second on, how long (0: to its end), and how loud, where and how quickly */
export interface Piece { clip: Ready; level: Level; at: number; length: number; gain: number; pan: number; rate: number }
export interface Playing { stop(): void }
type Play = (piece: Piece) => Playing | null;

interface Air { clip: Ready; time: number; playing: Playing | null; begun: boolean }

export class Blows {
  private readonly air = new Map<number, Air>();
  private lastBlow: Ready | null = null;
  private lastBlock: Ready | null = null;

  constructor(private readonly files: Recordings) {}

  begin(): void { this.air.clear(); }

  /** For every picture: whose blow is on its way? */
  next({ world }: Pick<Frame, 'world'>, play: Play): void {
    for (const f of world.fighters) {
      const kind = f.holds[f.hand] ?? 'fist', rate = BLADES[kind], known = this.air.get(f.id);
      if (f.state !== 'strike' || !rate) {
        // Struck in the middle of it: no blow comes any more
        if (known?.begun && known.time < strikeOf(f.holds[f.hand]).windup) known.playing?.stop();
        this.air.delete(f.id);
        continue;
      }
      let mine = known && f.time >= known.time ? known : null;
      if (!mine) {
        const clip = this.files.pick('blow', this.lastBlow);
        if (!clip) { this.air.delete(f.id); continue; }
        this.lastBlow = clip;
        this.air.set(f.id, mine = { clip, time: f.time, playing: null, begun: false });
      }
      mine.time = f.time;
      const { clip } = mine, left = strikeOf(f.holds[f.hand]).windup + THERE - f.time, long = (clip.hitAt ?? 0) / rate;
      if (mine.begun || left > long || left <= 0 || long < LEAST) continue;
      mine.begun = true;
      this.files.heard?.('blow', clip.take);
      mine.playing = play({ clip, level: 'swing', at: (long - left) * rate, length: left * rate, gain: gainTo(clip, LOUD.blow), pan: panOf(f.x, world.arena.width), rate });
    }
  }

  /** Whether files say everything about this event. Then nothing is drawn for it. */
  hears(event: GameEvent, world: World, play: Play): boolean {
    const pan = panOf(event.x, world.arena.width);
    switch (event.type) {
      case 'swing': return (this.air.get(event.who)?.clip.hitAt ?? 0) >= LEAST;
      case 'hit': {
        const rate = BLADES[event.kind];
        if (!event.kills || !rate) return false;
        // The same one whose air was heard
        const clip = (event.thrown ? null : this.air.get(event.by)?.clip) ?? this.files.pick('blow', this.lastBlow);
        this.files.heard?.('blow', clip?.take ?? '');
        if (!clip) return false;
        play({ clip, level: 'killHit', at: clip.hitAt ?? 0, length: 0, gain: gainTo(clip, LOUD.blow), pan, rate });
        return true;
      }
      case 'block': {
        // A perfect block has a sound of its own, that says so
        if (event.kind === 'fist' || event.perfect || !world.fighters[event.who]) return false;
        const clip = this.files.pick('metalWood', this.lastBlock);
        this.files.heard?.('metalWood', clip?.take ?? '');
        if (!clip) return false;
        this.lastBlock = clip;
        play({ clip, level: 'block', at: clip.hitAt ?? 0, length: 0, gain: gainTo(clip, LOUD.metalWood), pan, rate: BLADES[event.kind] ?? 1 });
        // A shield that breaks is heard on top of it
        return !event.broken;
      }
      default: return false;
    }
  }
}
