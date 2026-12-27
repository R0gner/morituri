/** What the fight asks of the music. Knows no sound, so it can be tested without a browser. */
import { numbers, type Frame, type World } from '../sim';

/** silent: the last kill. victory: a short one, after that the music goes on by itself as in the menu. */
export type Mood = 'menu' | 'calm' | 'fight' | 'last' | 'silent' | 'victory';
export type Scene = 'menu' | 'fight' | 'end';

/** Real seconds of silence after the last kill: until the round is counted, and by then it is known whether the match is won */
export const SILENCE = numbers.LAST_KILL.time + 0.2;
/** Of a round that begins with two there is no "only two are left": it gets there after so many seconds */
export const DUEL = 15;

export class Follow {
  private over = 0;
  private two = false;

  begin(): void { this.over = 0; this.two = false; }

  next({ world, slow, seconds, events }: Pick<Frame, 'world' | 'slow' | 'seconds' | 'events'>, scene: Scene): Mood {
    if (events.some((e) => e.type === 'twoLeft')) this.two = true;
    if (scene === 'menu') return 'menu';
    if (scene === 'end') return 'victory';
    if (slow < 1) {
      this.over += seconds;
      return this.over < SILENCE ? 'silent' : 'calm';
    }
    if (world.phase !== 'fight') return 'calm';
    return this.two || isDuel(world) ? 'last' : 'fight';
  }
}
const isDuel = (world: World): boolean => world.fighters.length === 2 && world.time > DUEL;
