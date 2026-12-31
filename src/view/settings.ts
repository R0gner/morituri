/** What people may choose about the picture. A plain object: the menus write into it, the picture reads it all the time. */
export type Quality = 'low' | 'middle' | 'high';

export const settings: { blood: boolean; shake: boolean; quality: Quality; own(person: string): boolean } = {
  blood: true,                                      // false: dust instead
  shake: true,
  quality: 'high',                                  // the best that is tried, it lowers itself from there
  own: () => true,                                  // whether this person sits here: online the others are at their own devices
};

export interface Grade { pixels: number; most: number; shadows: number; every: number; particles: number; crowd: number; tiers: number; bodies: number; near: boolean }
/** every: so many pictures share one drawing of the shadows. On the best each has its own, they would jerk behind somebody who rolls.
 * tiers: rows of stands. bodies: metres, whoever in them is closer to the camera has a detailed body, 0: nobody.
 * near: from close by a fine gladiator with pictures of its own (near.ts), only where there is a chip for it.
 * pixels: of the picture for one of the screen, at most. most: pixels of the whole picture, in millions,
 * however large the page is: a television with 4K gets the same as a screen of 1930 x 1085, only the signs above it are sharper. */
export const GRADES: Readonly<Record<Quality, Grade>> = {
  low: { pixels: 1, most: 1, shadows: 1024, every: 2, particles: 0.35, crowd: 0.5, tiers: 2, bodies: 0, near: false },
  middle: { pixels: 1, most: 1.5, shadows: 2048, every: 2, particles: 0.7, crowd: 1, tiers: 3, bodies: 11, near: false },
  high: { pixels: 2, most: 2.1, shadows: 2048, every: 1, particles: 1, crowd: 1, tiers: 3, bodies: 17, near: true },
};
const ORDER: readonly Quality[] = ['low', 'middle', 'high'];
const SLOW = 0.020, FOR = 2;
/** So many pictures one after the other that take as long as this: there is no graphics chip, at once to the lowest */
const CRAWLS = 0.095, IN_A_ROW = 4;

/** If all grades together gain less than this, it was not the drawing: many televisions show 4K only 30 times per second */
const GAIN = 0.9, WORSE = 1.25, STEADY = 0.05;

/** Goes one grade down when pictures take longer than 20 ms for two seconds. Up again when somebody chooses it, or when it was of no use. */
export class Watch {
  private grade = settings.quality;
  private chosen = settings.quality;
  private slowFor = 0;
  private usual = 0.016;
  private crawling = 0;
  /** How long a picture took at the best, when it first went down */
  private first = 0;
  /** Going down was of no use: only if it gets slower than this */
  private slow = SLOW;

  /** After every picture. A pause (another window in front) does not count. */
  next(seconds: number): Quality {
    if (settings.quality !== this.chosen) { this.chosen = this.grade = settings.quality; this.slowFor = 0; this.slow = SLOW; }
    if (seconds <= 0 || seconds > 0.25) return this.grade;
    this.crawling = seconds >= CRAWLS ? this.crawling + 1 : 0;
    if (this.crawling >= IN_A_ROW) { this.grade = 'low'; this.first = Infinity; }
    this.usual += (seconds - this.usual) * 0.1;
    this.slowFor = this.usual > this.slow ? this.slowFor + seconds : 0;
    if (this.slowFor < FOR) return this.grade;
    this.slowFor = 0;
    const { grade } = this;
    if (grade === this.chosen) { this.first = this.usual; this.slow = SLOW; }
    if (grade === 'low' && grade !== this.chosen) {
      if (this.usual > STEADY || this.usual < this.first * GAIN) return this.grade;
      this.slow = this.first * WORSE;
      return this.grade = this.chosen;
    }
    this.grade = ORDER[Math.max(0, ORDER.indexOf(this.grade) - 1)]!;
    return this.grade;
  }
}
