/** What people have chosen, kept on this device. The menus write it, whoever needs it gets it through onOptions(). */
import type { Grade, MatchOptions } from '../sim';

export type Quality = 'low' | 'middle' | 'high';
export interface Options {
  goal: MatchOptions['goal'];
  /** Arenas that are switched off, so that new ones are on by themselves */
  without: string[];
  /** Bots fill up to so many fighters, 0: none */
  fill: number;
  grade: Grade;
  blood: boolean;
  shake: boolean;
  fps: boolean;
  /** Pages in the same network may compute the match */
  direct: boolean;
  quality: Quality;
  /** 0 to 10 */
  music: number;
  /** Composed by code, or pieces played by an orchestra */
  musicKind: 'own' | 'library';
  sounds: number;
  crowd: number;
  /** '': of the device */
  language: string;
  /** Of what is kept */
  version: number;
}
const STORED = 'morituri';
const USUAL: Options = { goal: { kind: 'first', rounds: 5 }, without: [], fill: 4, grade: 'easy', blood: true, shake: true, fps: false, direct: true, quality: 'high', music: 6, musicKind: 'own', sounds: 8, crowd: 6, language: '', version: 2 };

function load(): Options {
  const out: Options = { ...copy(USUAL), version: 1 };
  try {
    const kept = JSON.parse(localStorage.getItem(STORED) ?? '{}') as Record<string, unknown>;
    // Only what still looks like what it was
    for (const [k, v] of Object.entries(USUAL)) if (typeof kept[k] === typeof v && Array.isArray(kept[k]) === Array.isArray(v) && kept[k] !== null) Object.assign(out, { [k]: kept[k] });
  } catch { /* nothing is kept here */ }
  if (!['first', 'fixed'].includes(out.goal.kind) || !(out.goal.rounds > 0)) out.goal = { ...USUAL.goal };
  if (!['easy', 'middle', 'hard'].includes(out.grade)) out.grade = USUAL.grade;
  // All options are kept together, and middle was the usual one before: there it does not say that anybody wanted it
  if (out.version !== USUAL.version && out.grade === 'middle') out.grade = USUAL.grade;
  out.version = USUAL.version;
  if (!['low', 'middle', 'high'].includes(out.quality)) out.quality = USUAL.quality;
  if (!['own', 'library'].includes(out.musicKind)) out.musicKind = USUAL.musicKind;
  return out;
}
/** Old televisions do not know structuredClone */
function copy(o: Options): Options { return JSON.parse(JSON.stringify(o)) as Options; }

/** Ears do not count in steps of the same size */
export const loud = (steps: number): number => (steps / 10) ** 1.6;
export const options: Options = load();
const listeners: ((o: Options) => void)[] = [];
/** At once, and after every change */
export function onOptions(listener: (o: Options) => void): void { listeners.push(listener); listener(options); }
export function choose(change: Partial<Options>): void {
  Object.assign(options, change);
  try { localStorage.setItem(STORED, JSON.stringify(options)); } catch { /* then only until the page is closed */ }
  for (const l of listeners) l(options);
}
