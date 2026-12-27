/** What people may choose about the picture. A plain object: the menus write into it, the picture reads it all the time. */
export type Quality = 'low' | 'middle' | 'high';

export const settings: { blood: boolean; shake: boolean; quality: Quality } = {
  blood: true,                                      // false: dust instead
  shake: true,
  quality: 'high',                                  // the best that is tried, it lowers itself from there
};

export interface Grade { pixels: number; most: number; shadows: number; every: number; particles: number; crowd: number; tiers: number }
/** every: so many pictures share one drawing of the shadows. On the best each has its own, they would jerk behind somebody who rolls.
 * tiers: rows of stands. pixels: of the picture for one of the screen, at most. most: pixels of the whole picture, in millions. */
export const GRADES: Readonly<Record<Quality, Grade>> = {
  low: { pixels: 1, most: 1, shadows: 1024, every: 2, particles: 0.35, crowd: 0.5, tiers: 2 },
  middle: { pixels: 1, most: 2.1, shadows: 2048, every: 2, particles: 0.7, crowd: 1, tiers: 3 },
  high: { pixels: 2, most: 2.5, shadows: 2048, every: 1, particles: 1, crowd: 1, tiers: 3 },
};
const ORDER: readonly Quality[] = ['low', 'middle', 'high'];
const SLOW = 0.020, FOR = 2;
/** So many pictures one after the other that take as long as this: there is no graphics chip, at once to the lowest */
const CRAWLS = 0.095, IN_A_ROW = 4;

/** Goes one grade down when pictures take longer than 20 ms for two seconds. Up again only when somebody chooses it. */
export class Watch {
  private grade = settings.quality;
  private chosen = settings.quality;
  private slowFor = 0;
  private usual = 0.016;
  private crawling = 0;

  /** After every picture. A pause (another window in front) does not count. */
  next(seconds: number): Quality {
    if (settings.quality !== this.chosen) { this.chosen = this.grade = settings.quality; this.slowFor = 0; }
    if (seconds <= 0 || seconds > 0.25) return this.grade;
    this.crawling = seconds >= CRAWLS ? this.crawling + 1 : 0;
    if (this.crawling >= IN_A_ROW) this.grade = 'low';
    this.usual += (seconds - this.usual) * 0.1;
    this.slowFor = this.usual > SLOW ? this.slowFor + seconds : 0;
    if (this.slowFor < FOR) return this.grade;
    this.slowFor = 0;
    this.grade = ORDER[Math.max(0, ORDER.indexOf(this.grade) - 1)]!;
    return this.grade;
  }
}
