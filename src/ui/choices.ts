/** Match and settings: rows whose value left and right change, and what is played where. */
import { t } from '../i18n';
import type { MatchOptions } from '../sim';
import { fill, icon, make } from './dom';
import { plate, setTurn, type Screen } from './menu';
import { choose, options, type Options } from './options';

/** `turn` changes it by one, the finger and the mouse have a sign on both sides for it */
function row(go: string, label: string, value: Node | string, turn: (by: 1 | -1) => void): HTMLElement {
  const side = (by: 1 | -1): HTMLButtonElement => make('button.turn', { type: 'button', tabIndex: -1, onclick: (e: Event) => { e.stopPropagation(); turn(by); } }, icon(by < 0 ? 'less' : 'more'));
  const e = make('div.choice', { onclick: () => turn(1) }, make('span.label', {}, label), side(-1), make('span.value', {}, value), side(1));
  e.dataset['go'] = go;
  setTurn(e, turn);
  return e;
}
/** One after the other, and from the last back to the first */
const next = <T>(list: readonly T[], now: number, by: 1 | -1): T => list[(Math.max(0, now) + by + list.length) % list.length]!;

type Key = 'musicKind' | 'fill' | 'grade' | 'blood' | 'shake' | 'fps' | 'direct' | 'quality';
function oneOf<K extends Key>(key: K, label: string, values: readonly Options[K][], name: (v: Options[K]) => string, redraw: () => void): HTMLElement {
  return row(key, label, name(options[key]), (by) => { choose({ [key]: next(values, values.indexOf(options[key]), by) }); redraw(); });
}
const onOff = (key: 'blood' | 'shake' | 'fps' | 'direct', label: string, redraw: () => void): HTMLElement =>
  oneOf(key, label, [false, true], (v) => (v ? t().ui.settings.on : t().ui.settings.off), redraw);

const GOALS: readonly MatchOptions['goal'][] = [...[1, 2, 3, 5, 7, 10].map((rounds) => ({ kind: 'first' as const, rounds })), ...[3, 5, 10, 15].map((rounds) => ({ kind: 'fixed' as const, rounds }))];

export function rulesScreen(arenas: readonly string[], redraw: () => void, close: () => void): Screen {
  const words = t().ui.rules, at = GOALS.findIndex((g) => g.kind === options.goal.kind && g.rounds === options.goal.rounds);
  const goal = row('goal', words.goal, fill(words[options.goal.kind], { n: options.goal.rounds }), (by) => { choose({ goal: { ...next(GOALS, at, by) } }); redraw(); });
  const toggles = arenas.map((id) => {
    const off = options.without.includes(id);
    const e = plate(`arena-${id}`, t().ui.arenas[id] ?? id, () => {
      const without = off ? options.without.filter((a) => a !== id) : [...options.without, id];
      // One has to stay
      if (arenas.some((a) => !without.includes(a))) choose({ without });
      redraw();
    });
    e.classList.add('toggle');
    e.setAttribute('aria-pressed', String(!off));
    return e;
  });
  return {
    first: goal, back: close,
    element: make('section.choices', {},
      make('h2', {}, words.title),
      make('div.rows', {}, goal, oneOf('fill', words.bots, [0, 2, 3, 4, 5, 6, 7, 8], (n) => (n ? fill(words.fill, { n }) : words.none), redraw),
        oneOf('grade', words.grade, ['easy', 'middle', 'hard'], (g) => words[g], redraw), onOff('blood', words.blood, redraw)),
      make('div.arenas', {}, ...toggles),
      plate('done', t().ui.settings.done, close)),
  };
}

/** forbidden: the browser has refused it */
export interface Full { on: boolean; forbidden: boolean; toggle(): void }
export const fullState = ({ on, forbidden }: Full): string => { const words = t().ui.settings; return forbidden ? words.fullKey : on ? words.on : words.off; };
export interface SettingsWays { credits(): void; /** null: not here, the lab is a page of its own */ lab: ((what: 'sounds' | 'strike-spear' | 'speed') => void) | null; redraw(): void; close(): void; /** null: that is up to the lobby */ language: (() => void) | null; full: Full | null; online?: boolean }
export function settingsScreen({ redraw, close, language, full, credits, lab, online }: SettingsWays): Screen {
  const words = t().ui.settings;
  const loud = (key: 'music' | 'sounds' | 'crowd'): HTMLElement => {
    const bar = make('span.loud', {}, ...Array.from({ length: 10 }, (_, i) => make(i < options[key] ? 'i.full' : 'i')));
    bar.setAttribute('aria-label', String(options[key]));
    return row(key, words[key], bar, (by) => { choose({ [key]: Math.min(10, Math.max(0, options[key] + by)) }); redraw(); });
  };
  const first = loud('music');
  return {
    first, back: close,
    element: make('section.choices.settings', {},
      make('h2', {}, words.title),
      make('div.rows', {}, first, oneOf('musicKind', words.kind, ['own', 'library'], (k) => words[k], redraw), loud('sounds'), loud('crowd'),
        oneOf('quality', words.quality, ['low', 'middle', 'high'], (q) => words[q], redraw), onOff('blood', words.blood, redraw), onOff('shake', words.shake, redraw), onOff('fps', words.fps, redraw),
        online && onOff('direct', words.direct, redraw),
        full && row('full', words.full, fullState(full), full.toggle),
        language && row('language', words.language, document.documentElement.lang === 'de' ? 'Deutsch' : 'English', language)),
      make('div.row', {}, plate('done', words.done, close), plate('credits', words.credits, credits), lab && plate('lab', words.lab, () => lab('sounds')), lab && plate('figures', words.figures, () => lab('strike-spear')), lab && plate('faults', words.faults, () => lab('speed')))),
  };
}

export interface Credit { title: string; author: string; licence: string; licenceUrl: string; url: string; changed: boolean }
/** Whoever made what is not ours. The licences ask for it to be seen. */
export function creditsScreen(credits: readonly Credit[], close: () => void): Screen {
  const words = t().ui.settings, done = plate('done', words.done, close), plain = (url: string): string => url.replace(/^https:\/\/|\/$/g, '');
  return {
    first: done, back: close,
    element: make('section.credits', {},
      make('h2', {}, words.credits),
      ...Array.from(new Set(credits.map((c) => c.author)), (author) => {
        const of = credits.filter((c) => c.author === author), { licence, licenceUrl, changed } = of[0]!;
        return make('div.credit', {}, make('p', {}, author), make('p.titles', {}, of.map((c) => c.title).join(', ')), make('small', {}, `${licence}, ${plain(licenceUrl)}${changed ? `, ${words.changed}` : ''}`));
      }),
      done),
  };
}
