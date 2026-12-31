/** What somebody thinks of each variant, and which ones play now. Kept in this browser, and a text to send to somebody. */
import { fill } from '../ui';
import { t } from '../i18n';
import { ALL, recordings, type Slot } from '../sound';

/** Places in the list. What is mixed into the cry at random belongs to it. */
export const PLACES = ['blow', 'metalWood', 'killCheer', 'crowdBed', 'winCheer'] as const satisfies readonly Slot[];
export type Place = (typeof PLACES)[number];
export type Mark = 'super' | 'fine' | 'no';
const MARKS: readonly (Mark | null)[] = ['super', 'fine', 'no', null];
/** The drawn sound */
export const TODAY = '';

const STORED = 'morituri-ring';
interface Kept { marks: Record<string, Mark>; chosen: Partial<Record<Place, string>> }

function load(): Kept {
  const out: Kept = { marks: {}, chosen: {} };
  try {
    const { marks, chosen } = JSON.parse(localStorage.getItem(STORED) ?? '{}') as Partial<Kept>;
    for (const [key, mark] of Object.entries(marks ?? {})) if (MARKS.includes(mark)) out.marks[key] = mark;
    for (const place of PLACES) if (typeof chosen?.[place] === 'string') out.chosen[place] = chosen[place];
  } catch { /* nothing is kept here */ }
  return out;
}
const save = (kept: Kept): void => { try { localStorage.setItem(STORED, JSON.stringify(kept)); } catch { /* then only until the page is closed */ } };

export class Marks {
  private readonly kept = load();

  /** Before anything is loaded: what was chosen here last */
  constructor() { Object.assign(recordings.chosen, this.kept.chosen); }

  /** Drawn, all of them by turns where there are several of the same, then one by one */
  variants(place: Place): string[] {
    const takes = [...new Set(recordings.all(place).map((c) => c.take))], turns = place !== 'blow' && place !== 'metalWood' && takes.length > 1;
    return [TODAY, ...(turns ? [ALL] : []), ...takes];
  }
  /** What is heard there now */
  now(place: Place): string { return recordings.has(place) ? recordings.chosen[place]! : TODAY; }
  go(place: Place, by: 1 | -1): void {
    const all = this.variants(place), next = all[(all.indexOf(this.now(place)) + by + all.length) % all.length]!;
    recordings.chosen[place] = this.kept.chosen[place] = next;
    save(this.kept);
  }
  of(place: Place, take = this.now(place)): Mark | null { return this.kept.marks[`${place}/${take}`] ?? null; }
  /** The next mark for what is heard now */
  mark(place: Place): void {
    const key = `${place}/${this.now(place)}`, next = MARKS[(MARKS.indexOf(this.of(place)) + 1) % MARKS.length];
    if (next) this.kept.marks[key] = next; else delete this.kept.marks[key];
    save(this.kept);
  }
  /** The letter, and the few words for it */
  name(place: Place, take = this.now(place)): { letter: string; words: string } {
    const { ring } = t(), clip = recordings.all(place).find((c) => c.take === take);
    if (take === TODAY) return { letter: '', words: ring.today };
    if (take === ALL) return { letter: '', words: ring.turns };
    const known = place === 'blow' || place === 'metalWood' ? ring.variants[place][take] : undefined;
    return { letter: take, words: known ?? clip?.words ?? '' };
  }
  spoken(place: Place, take = this.now(place)): string { const { letter, words } = this.name(place, take); return [letter, words].filter(Boolean).join(', '); }
  /** For somebody who has not been there */
  told(): string {
    const { ring } = t();
    return [ring.title, ...PLACES.flatMap((place) => [
      '', fill(ring.nowPlays, { place: ring.places[place], what: this.spoken(place) }),
      ...(['super', 'fine', 'no'] as const).flatMap((mark) => {
        const mine = Object.entries(this.kept.marks).filter(([key, m]) => m === mark && key.startsWith(`${place}/`)).map(([key]) => this.spoken(place, key.slice(place.length + 1))).sort();
        return mine.length ? [`  ${ring.marks[mark]}: ${mine.join('; ')}`] : [];
      }),
    ])].join('\n');
  }
}
