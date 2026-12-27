/** The menus: before the fight, after it, in the middle of it. */
import { t } from '../i18n';
import type { DeviceKind } from '../input';
import type { Person } from '../sim';
import { fill, icon, make } from './dom';
import { glyph } from './glyph';
import { plate, type Screen } from './menu';

/** What the menus can do. src/flow.ts knows how. */
export interface Ways {
  fight(): void;
  toMenu(): void;
  goOn(): void;
  rules(): void;
  settings(): void;
  how(): void;
  /** null: there is no lobby */
  leave: (() => void) | null;
  join(touch: boolean): void;
  second(): void;
  recolor(person: string): void;
  rename(person: string): void;
  out(person: string): void;
}

export const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches;
const away = (ways: Ways): HTMLElement | null => ways.leave && plate('leave', t().back, ways.leave, icon('leave'));

export interface StartState { people: readonly Person[]; bots: readonly Person[]; fixed: boolean; second: boolean; most: number; kind: DeviceKind }
export function startScreen(state: StartState, ways: Ways): Screen {
  const { people, bots, fixed, most, kind } = state, words = t().ui.start;
  const places = make('div.places', {}, ...[...people, ...bots].map((p) => placeOf(p, !fixed && !p.bot, ways)),
    ...Array.from({ length: Math.max(0, most - people.length - bots.length) }, () => make('div.place.free', {}, icon('place'))));
  const fight = people.length ? plate('fight', words.fight, ways.fight, glyph(kind, 'ok')) : null;
  fight?.classList.add('big');
  const join = make('button.join', { type: 'button', tabIndex: -1 }, isTouch() ? words.joinTouch : words.join);
  join.onclick = () => ways.join(isTouch());
  return {
    first: fight ?? undefined,
    element: make('section.start', {},
      make('h1', {}, t().title),
      places,
      fight ? make('p.more', {}, fixed || people.length >= most ? '' : words.more) : join,
      fight && make('div.row', {}, fight),
      make('div.row', {},
        plate('rules', words.rules, ways.rules), plate('how', words.how, ways.how), plate('settings', words.settings, ways.settings),
        state.second && plate('second', words.second, ways.second), away(ways))),
  };
}
function placeOf(p: Person, own: boolean, ways: Ways): HTMLElement {
  const shield = own ? make('button.shield', { type: 'button', tabIndex: -1, onclick: () => ways.recolor(p.id) }, icon('shield', p.color)) : make('div.shield', {}, icon('shield', p.color));
  const name = own ? make('button.name', { type: 'button', tabIndex: -1, onclick: () => ways.rename(p.id) }, p.name) : make('div.name', {}, p.bot ? t().ui.start.bot : p.name);
  if (own) { shield.dataset['go'] = `color-${p.id}`; name.dataset['go'] = `name-${p.id}`; }
  return make(p.bot ? 'div.place.bot' : 'div.place', {}, shield, name);
}

export interface Row { person: Person; wins: number }
export interface EndState { winner: Person | null; rows: readonly Row[]; deeds: readonly { label: string; value: string }[]; kind: DeviceKind }
export function endScreen({ winner, rows, deeds, kind }: EndState, ways: Ways): Screen {
  const words = t().ui.end, again = plate('again', words.again, ways.fight, glyph(kind, 'ok')), title = make('h2', {}, winner ? fill(words.wins, { name: winner.name }) : t().ui.round.nobody);
  if (winner) title.style.color = winner.color;
  again.classList.add('big');
  return {
    first: again,
    element: make('section.end', {},
      make('div.head', {}, icon('laurel'), title),
      make('ol.ranks', {}, ...rows.map(({ person, wins }) => make('li', {}, icon('shield', person.color), make('span.name', {}, person.name), make('b', {}, String(wins))))),
      deeds.length ? make('dl.deeds', {}, ...deeds.map(({ label, value }) => make('div', {}, make('dt', {}, label), make('dd', {}, value)))) : null,
      make('div.row', {}, again, plate('menu', words.menu, ways.toMenu), away(ways))),
  };
}

export function pauseScreen(missing: readonly Person[], kind: DeviceKind, ways: Ways): Screen {
  const words = t().ui.pause, on = plate('on', missing.length ? fill(words.without, { name: missing.map((p) => p.name).join(', ') }) : words.on, ways.goOn, glyph(kind, 'ok'));
  return {
    first: on, back: ways.goOn, pause: ways.goOn,
    element: make('section.pause', {},
      make('h2', {}, words.title),
      ...missing.map((p) => make('p.gone', {}, icon('shield', p.color), fill(words.gone, { name: p.name }))),
      make('div.column', {}, on, plate('how', t().ui.start.how, ways.how), plate('settings', t().ui.start.settings, ways.settings), plate('menu', words.end, ways.toMenu), away(ways))),
  };
}
