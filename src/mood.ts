/**
 * How excited the audience is, in one place: what is heard of it (sound/audience.ts) and what is seen of it (view/arenas/crowd.ts) go up
 * and down together. The sound moves it on with every picture, also while nothing can be heard yet.
 */
import type { World } from './sim';

/** What the audience notices */
export type CrowdCue = 'excitement' | 'twoLeft' | 'roar' | 'gasp' | 'cheer' | 'groan' | 'winSwell' | 'matchWin' | 'angry';

/** Seconds: kills this close are one cry. How much a kill excites, how quickly it goes up while it is close, and down again. */
export const SAME = 0.35;
const KILL = 0.35, RISES = 0.6, FALLS = 0.08;
/** Seconds: so long they cheer at the end if nobody says how long it is heard */
const CHEERS = 6.5;

export const living = (world: World): number => world.fighters.filter((f) => f.state !== 'dead').length;

export class Mood {
  /** 0 to 1 */
  level = 0;
  /** Seconds: so long they still cheer for the end of the round */
  cheering = 0;
  private wanted = 0;
  private sinceKill = 99;

  begin(): void { this.wanted = 0; this.cheering = Math.min(this.cheering, 0.6); }
  /** Somebody comes close to it */
  stir(by: number): void { this.wanted = Math.min(1, this.wanted + by); }
  /** The cheering is heard for so long */
  cheers(seconds = CHEERS): void { this.cheering = seconds; }
  react(cue: CrowdCue): void {
    switch (cue) {
      case 'roar':
        this.stir(this.sinceKill < SAME ? KILL / 2 : KILL);
        if (this.sinceKill >= SAME) this.sinceKill = 0;
        return;
      case 'cheer': return this.cheers();
      case 'excitement': return this.stir(0.03);
      case 'gasp': return this.stir(0.08);
      case 'angry': return this.stir(0.3);
      default: return;
    }
  }

  /** They never calm down below this while it is that close */
  static floor(world: World): number {
    if (world.phase !== 'fight') return 0;
    const left = living(world), close = world.edge > 0 || world.fighters.some((f) => f.state === 'down' || f.state === 'pinned');
    if (left <= 2) return close ? 0.8 : 0.55;
    if (close) return 0.55;
    return left * 2 <= world.fighters.length ? 0.25 : 0;
  }
  next(world: World, seconds: number): void {
    const over = world.phase === 'over', floor = Mood.floor(world);
    this.sinceKill += seconds;
    this.cheering = Math.max(0, this.cheering - seconds);
    this.wanted = this.wanted < floor ? Math.min(floor, this.wanted + RISES * seconds) : Math.max(over ? Math.min(this.wanted, 0.1) : floor, this.wanted - (over ? 0.22 : FALLS) * seconds);
    this.level += (this.wanted - this.level) * (1 - Math.exp(-seconds / 0.15));
  }
}
/** That of this page */
export const mood = new Mood();
