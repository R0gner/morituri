/** Somebody at this device: their name, their colour, and the way out. Each types with what they hold: keys, fingers, or a controller with the letters on the screen. */
import { t } from '../i18n';
import { isPad, type DeviceKind } from '../input';
import { cleanName, LONGEST } from '../names';
import type { Person } from '../sim';
import { icon, make } from './dom';
import { glyph } from './glyph';
import { plate, type Screen } from './menu';

/** The sharp s has no capital that people would expect */
const capital = (c: string): string => (c === '\u00df' ? c : c.toUpperCase());
/** What is typed with a controller. Capitals come by themselves: at the beginning and after a space. */
export function typed(text: string, letter: string): string {
  if (Array.from(text).length >= LONGEST) return text;
  return text + (!text || text.endsWith(' ') || text.endsWith('-') ? capital(letter) : letter.toLowerCase());
}
export const erased = (text: string): string => Array.from(text).slice(0, -1).join('');

/** The letters for whoever holds a controller. last: stands behind them. */
export function letterKeys(rows: readonly string[], type: (letter: string) => void, last: HTMLElement): HTMLElement {
  const lines = rows.map((row) => make('div', {}, ...Array.from(row, (c) => {
    const e = make('button.letter', { type: 'button', tabIndex: -1, onclick: () => type(c) }, c === ' ' ? t().ui.person.space : capital(c));
    e.dataset['go'] = `letter-${c === ' ' ? 'space' : c}`;
    e.classList.toggle('long', c === ' ');
    return e;
  })));
  lines[lines.length - 1]!.append(last);
  return make('div.letters', {}, ...lines);
}

export interface PersonWays {
  /** Gives the next colour nobody has, and says which one it is */
  recolor(): string;
  /** A name of ours that nobody has */
  random(now: string): string;
  /** null: they may stay as they are called */
  done(name: string | null): void;
  out(): void;
}
/** kind: what this person holds */
export function personScreen(person: Person, kind: DeviceKind, ways: PersonWays): Screen {
  const words = t().ui.person, pad = isPad(kind), shield = icon('shield', person.color);
  const field = make('input', { type: 'text', value: person.name, maxLength: LONGEST, tabIndex: -1, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
  field.setAttribute('aria-label', words.name);
  field.setAttribute('autocapitalize', 'words');
  field.dataset['go'] = 'text';
  field.onclick = () => field.focus();
  field.onchange = () => { field.value = cleanName(field.value); };
  const say = (text: string): void => { field.value = text; };
  const recolor = (): void => { shield.style.color = ways.recolor(); };
  const erase = (): void => say(erased(field.value)), done = (): void => ways.done(cleanName(field.value) || null);
  const sign = (action: 'back' | 'pause' | 'person'): HTMLElement | null => (pad ? glyph(kind, action) : null);
  const keys = pad ? letterKeys([...words.letters, ' -'], (c) => say(typed(field.value, c)), plate('erase', words.erase, erase, sign('back'))) : null;
  const finish = plate('done', words.done, done, sign('pause'));
  // Fingers and keys can write at once
  if (kind !== 'touch' && !pad) queueMicrotask(() => { field.focus(); field.select(); });
  return {
    first: keys?.querySelector<HTMLElement>('button') ?? finish,
    // As with every name that is written with a controller: the last letter, and out of it once there is none
    back: () => { if (pad && field.value) erase(); else ways.done(null); },
    quit: () => ways.done(null),
    pause: () => { if (pad) done(); else ways.done(null); },
    press(what) {
      if (!pad || what !== 'person') return false;
      recolor();
      return true;
    },
    element: make('section.person', {},
      make('div.head', {}, shield, field),
      keys,
      make('div.row', {}, plate('recolor', words.color, recolor, sign('person')), plate('random', words.random, () => say(ways.random(field.value))), plate('out', words.out, ways.out)),
      make('div.row', {}, finish, pad ? plate('cancel', words.cancel, () => ways.done(null)) : null)),
  };
}
