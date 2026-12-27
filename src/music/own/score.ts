/**
 * The piece: bar after bar, without any sound, so that it can be tested and compared.
 * 100 beats per minute, four to the bar, on D. Phrygian and Dorian take turns. Sections of four to eight bars,
 * each with drums, an instrument in front and a scale chosen by a seeded chance, never the same twice in a row.
 */
import type { Going } from '../deck';

/** Seconds of a sixteenth */
export const STEP = 0.15;
export const STEPS = 16;
export const BAR = STEP * STEPS;

export type Voice = 'skin' | 'far' | 'dum' | 'tek' | 'iron' | 'chain' | 'shake' | 'lyre' | 'horn' | 'blast' | 'drone' | 'voices';
export interface Note {
  /** Sixteenths since the beginning of the bar */
  step: number;
  voice: Voice;
  /** Semitones above the lowest D of the instrument */
  pitch: number;
  /** 0 to 1 */
  gain: number;
}

const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10, 12], DORIAN = [0, 2, 3, 5, 7, 9, 10, 12];
type Front = 'drums' | 'horns' | 'voices' | 'lyre' | 'thin';
const FRONTS: readonly Front[] = ['drums', 'horns', 'voices', 'lyre', 'thin', 'horns', 'drums', 'lyre'];

// One sign for each sixteenth, 1 to 9 is how hard
const SKIN = [
  '9.....7...5.....', '9.......7..6....', '9..7....8.......', '9.....6.8.....5.', '8...........7.6.',
  '9.......5.7.....', '9..6..7.........', '9.........7..5..', '8..5......8.....', '9...........6...',
];
/** The low and the high side of the frame drum */
const FRAME: readonly (readonly [string, string])[] = [
  ['7...3...6.......', '..3.4.3...4.3.4.'], ['7.....5...6.....', '...34..3.3..4.33'], ['6..5..5.........', '.2..3..34..3.4..'],
  ['7.......6..5....', '..4.34..2.4...43'], ['6...6.....5.....', '..3...4.3...4.3.'], ['7..4......6..4..', '.....33.4.3...3.'],
  ['6.......7.......', '...3..3....3..3.'], ['7.4.....5.4.....', '.....4.3.....4.3'], ['6.....6.....5...', '..23...4..23...4'],
];
const LAST_SKIN = ['9..7..8.9..7..8.', '9.....8.9..7..8.', '9..7..9...7.8...', '9...8...9..7..8.', '9..8..8..8..8.7.', '9.....7.9.7...8.', '9.7...9...8..7..'];
const LAST_FRAME: readonly (readonly [string, string])[] = [
  ['7..5..6.7..5..6.', '.34.34.3.34.34.4'], ['7...6...7...6...', '.343.343.343.344'], ['7.5...6.7.5...6.', '...343.3...343.4'],
  ['7..5....7..5..5.', '.34.3434.34.34.3'], ['6.....6.....6...', '3.4343.34343.434'],
];
const FILLS = ['........5.6.7.88', '......5..6..7.8.', '........7..7..9.', '....4.5.6.7.8.8.', '..........6.7.88', '............7788'];
const FAR = ['7...............', '6.......3.......', '..........4.5...', '7.....4.........', '................', '5...........3...', '................'];
/** Bar, sixteenth and step of the scale of long low notes */
type Phrase = readonly (readonly [bar: number, step: number, degree: number])[];
const PHRASES: readonly Phrase[] = [
  [[0, 0, 0], [2, 0, 1]], [[0, 0, 0], [1, 8, 4]], [[1, 0, 2], [2, 8, 1]], [[0, 0, 4], [2, 0, 3], [3, 0, 2]],
  [[0, 8, 0], [3, 0, 4]], [[0, 0, 1], [1, 8, 0]], [[1, 0, 0], [1, 0, 4]], [[0, 0, 2], [2, 0, 0], [2, 0, 4]], [[0, 0, 0], [0, 0, 4], [3, 0, 1]],
];

/** mulberry32: the same seed, the same music */
export function chance(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Section { bars: number; front: Front; scale: readonly number[]; skin: [string, string]; frame: [readonly [string, string], readonly [string, string]]; phrase: Phrase; riff: readonly (readonly [number, number])[]; shake: boolean; iron: number }

export class Composer {
  private readonly random: () => number;
  private readonly lately = new Map<object, number[]>();
  private section!: Section;
  private at = 0;
  private droneFor = 0;
  private voicesFor = 0;
  private mood: Going = 'menu';
  /** Bars since the mood has changed */
  private since = 0;

  constructor(seed: number) { this.random = chance(seed); this.turn(); }

  bar(mood: Going): Note[] {
    if (mood !== this.mood) { this.mood = mood; this.since = 0; this.turn(); }
    if (this.at >= this.section.bars) this.turn();
    const out: Note[] = [];
    if (--this.droneFor < 0) { this.droneFor = 3; out.push({ step: 0, voice: 'drone', pitch: 0, gain: mood === 'last' ? 1 : 0.8 }); }
    this.voicesFor--;
    MOODS[mood].call(this, out);
    this.at++;
    this.since++;
    return out;
  }
  /** The last beat before the two who are left */
  pickup(): Note[] { return [0, 1, 2, 3].map((i) => ({ step: i, voice: i % 2 ? 'tek' : 'dum', pitch: 0, gain: 0.45 + i * 0.15 })); }

  /** Far away, and room between everything */
  menu(out: Note[]): void {
    const { at, section: s } = this;
    this.play(out, 'far', this.pick(FAR), 0.7);
    if (s.front !== 'thin' && at % 2 === 0) this.pluck(out, 1 + Math.floor(this.random() * 3), 0.6);
    if (s.front === 'voices' && at === 1) this.sing(out, 0.5);
  }
  calm(out: Note[]): void {
    this.menu(out);
    this.play(out, 'dum', this.at % 2 ? '4.........3.....' : '5...............', 0.7);
    if (this.section.shake) this.play(out, 'shake', '2...3...2...3...', 0.6);
  }
  fight(out: Note[]): void {
    const { at, since, section: s } = this, end = at === s.bars - 1, other = at % 4 === 2 ? 1 : 0, thin = s.front === 'thin';
    // A breath: one blow, and then only what rings
    if (end && since > 6 && this.random() < 0.22) { out.push({ step: 0, voice: 'skin', pitch: 0, gain: 0.8 }, { step: 0, voice: 'chain', pitch: 0, gain: 0.5 }); return; }
    if (!thin || at === 0) this.play(out, 'skin', s.skin[other], 0.85);
    if (end && !thin) this.play(out, 'skin', this.pick(FILLS), 0.6);
    this.play(out, 'dum', s.frame[other]![0], 0.85);
    this.play(out, 'tek', s.frame[other]![1], thin ? 0.6 : 0.8);
    if (s.shake) this.play(out, 'shake', '3.2.4.2.3.2.4.2.', 0.8);
    if (since >= 2 && s.iron && at % s.iron === s.iron - 1) out.push({ step: this.random() < 0.5 ? 12 : 4, voice: this.random() < 0.6 ? 'iron' : 'chain', pitch: 0, gain: 0.35 + this.random() * 0.25 });
    if (s.front === 'horns') this.blow(out, 0.8);
    if (s.front === 'voices' && this.voicesFor < 0) this.sing(out, 0.75);
    if (s.front === 'lyre') this.riff(out, 0.6);
  }
  last(out: Note[]): void {
    const { at, since, section: s } = this, end = at === s.bars - 1;
    if (!since) out.push({ step: 0, voice: 'iron', pitch: 0, gain: 0.7 });
    this.play(out, 'skin', LAST_SKIN[this.index(LAST_SKIN)]!, 1);
    if (end) this.play(out, 'skin', this.pick(FILLS), 0.8);
    const frame = this.at % 4 === 3 || !this.lastFrame ? this.lastFrame = this.pick(LAST_FRAME) : this.lastFrame;
    this.play(out, 'dum', frame[0], 1);
    this.play(out, 'tek', frame[1], 1);
    this.play(out, 'shake', '4.3.5.3.4.3.5.3.', 0.8);
    if (at % 2) out.push({ step: 4 + 8 * Math.floor(this.random() * 2), voice: 'iron', pitch: 0, gain: 0.4 + this.random() * 0.2 });
    // The half step above, and back: it wants to go on
    if (at % 2 === 0) {
      const high = this.random() < 0.5 ? 7 : 0;
      out.push({ step: 0, voice: 'blast', pitch: high, gain: 0.8 }, { step: this.random() < 0.5 ? 6 : 8, voice: 'blast', pitch: high + (s.scale[1] === 1 ? 1 : -2), gain: 0.65 });
    }
    if (s.front !== 'drums' && this.voicesFor < 0) this.sing(out, 0.8);
    if (s.front === 'lyre' || s.front === 'thin') this.riff(out, 0.55);
  }
  private lastFrame: readonly [string, string] | null = null;

  private turn(): void {
    const any = <T>(list: readonly T[]): T => this.pick(list), r = this.random;
    const scale = r() < 0.65 ? PHRYGIAN : DORIAN, beats = r() < 0.5 ? [0, 3, 6, 8, 11, 14] : [0, 4, 6, 10, 12];
    const low = scale.slice(0, 5);
    let front = any(FRONTS);
    // A fight does not begin with a pause, and none lasts for half of a round
    while (!this.since && front === 'thin') front = any(FRONTS);
    this.section = {
      bars: front === 'thin' ? 4 : [4, 4, 6, 8][Math.floor(r() * 4)]!, front, scale, skin: [any(SKIN), any(SKIN)], frame: [any(FRAME), any(FRAME)], phrase: any(PHRASES),
      riff: beats.filter(() => r() < 0.8).map((step) => [step, low[Math.floor(r() * low.length)]!] as const), shake: r() < 0.4, iron: Math.floor(r() * 4),
    };
    this.at = 0;
  }
  /** Not one of the last few */
  private index(list: readonly unknown[]): number {
    const before = this.lately.get(list) ?? [], free = list.map((_, i) => i).filter((i) => !before.includes(i)), i = free[Math.floor(this.random() * free.length)]!;
    this.lately.set(list, [...before, i].slice(-Math.min(3, Math.floor(list.length / 2))));
    return i;
  }
  private pick<T>(list: readonly T[]): T { return list[this.index(list)]!; }

  /** Nobody plays a bar twice in quite the same way */
  private play(out: Note[], voice: Voice, pattern: string, loud: number): void {
    for (let step = 0; step < pattern.length; step++) {
      const force = Number(pattern[step]) || 0, r = this.random();
      // A drum has one skin: where it is struck already, a fill adds nothing
      if (!force || (step && force < 6 && r < 0.1) || out.some((n) => n.voice === voice && Math.round(n.step) === step)) continue;
      out.push({ step: step ? step + (this.random() - 0.5) * 0.09 : 0, voice, pitch: 0, gain: Math.min(1, (force / 9) * loud * (0.85 + this.random() * 0.25)) });
    }
  }
  private pluck(out: Note[], count: number, loud: number): void {
    let step = Math.floor(this.random() * 4) * 2, note = Math.floor(this.random() * 5);
    for (let i = 0; i < count && step < STEPS; i++) {
      out.push({ step: step + this.random() * 0.15, voice: 'lyre', pitch: this.section.scale[note]!, gain: loud * (0.7 + this.random() * 0.3) });
      step += 2 + Math.floor(this.random() * 3) * 2;
      note = Math.min(7, Math.max(0, note + Math.floor(this.random() * 5) - 2));
    }
  }
  private riff(out: Note[], loud: number): void {
    for (const [step, pitch] of this.section.riff) if (this.random() < 0.85) out.push({ step: step + this.random() * 0.06, voice: 'lyre', pitch, gain: loud * (0.75 + this.random() * 0.25) });
  }
  private blow(out: Note[], loud: number): void {
    for (const [bar, step, degree] of this.section.phrase) if (bar === this.at % 4) out.push({ step, voice: 'horn', pitch: this.section.scale[degree]!, gain: loud * (0.85 + this.random() * 0.15) });
  }
  private sing(out: Note[], loud: number): void {
    this.voicesFor = 2 + Math.floor(this.random() * 2);
    out.push({ step: 0, voice: 'voices', pitch: this.random() < 0.7 ? 0 : this.section.scale[1] === 1 ? 1 : 5, gain: loud });
  }
}
const MOODS: Record<Going, (this: Composer, out: Note[]) => void> = { menu: Composer.prototype.menu, calm: Composer.prototype.calm, fight: Composer.prototype.fight, last: Composer.prototype.last };

/** Up over the third and the fourth to a bright end on D, seven seconds */
export const VICTORY: { bars: number; notes: readonly Note[] } = {
  bars: 4,
  notes: ([
    [0, 'skin', 0, 1], [0, 'drone', 0, 0.8], [0, 'blast', 0, 0.8], [0, 'blast', 7, 0.7], [6, 'dum', 0, 0.8], [8, 'skin', 0, 0.8], [8, 'blast', 3, 0.8], [8, 'blast', 10, 0.7],
    [14, 'dum', 0, 0.8], [16, 'skin', 0, 0.9], [16, 'blast', 5, 0.9], [16, 'blast', 12, 0.8], [20, 'dum', 0, 0.6], [21, 'dum', 0, 0.7], [22, 'skin', 0, 0.7], [23, 'skin', 0, 0.8],
    [24, 'skin', 0, 1], [24, 'iron', 0, 0.5], [24, 'horn', 0, 0.9], [24, 'horn', 7, 0.8], [24, 'horn', 16, 0.7], [24, 'voices', 0, 1], [40, 'skin', 0, 0.6], [44, 'far', 0, 0.8],
  ] as const).map(([step, voice, pitch, gain]) => ({ step, voice, pitch, gain })),
};
