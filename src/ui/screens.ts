/** The menus: before the fight, after it, in the middle of it. */
import { t } from '../i18n';
import type { DeviceKind } from '../input';
import type { Person } from '../sim';
import { fill, icon, inColor, make } from './dom';
import { botsRow, turnBots, type Bots } from './bots';
import { fullState, type Full } from './choices';
import { glyph } from './glyph';
import { plate, type Screen } from './menu';
import { fitted, nameTag } from './name';
import { roomRow } from './rooms';

/** What the menus can do. src/flow.ts knows how. */
export interface Ways {
  fight(): void;
  toMenu(): void;
  goOn(): void;
  /** Asks whether to go on without whoever has lost their controller */
  without(): void;
  rules(): void;
  settings(): void;
  how(): void;
  /** How the game gets onto the home screen */
  home(): void;
  /** null: there is no lobby */
  leave: (() => void) | null;
  join(touch: boolean): void;
  second(): void;
  recolor(person: string): void;
  /** Playing together over the net */
  online(): void;
  invite(): void;
  leaveRoom(): void;
  /** Their own page: name, colour, the way out */
  person(person: string): void;
}

export const isTouch = (): boolean => matchMedia('(pointer: coarse)').matches;
const away = (ways: Ways): HTMLElement | null => ways.leave && plate('leave', t().back, ways.leave, icon('leave'));

/** It begins for everybody. A finger or the mouse means it, everybody else has to hold the button: whoever joins or loses presses it again without looking. */
function mustHold(e: HTMLElement, kind: DeviceKind): void { if (kind !== 'touch') e.append(make('small', {}, t().ui.start.hold), make('i.holding')); }

/** choosing: they have a place, but no figure yet. awaited: those of them nobody begins without. */
export interface StartState { people: readonly Person[]; choosing: readonly Person[]; awaited: readonly Person[]; bots: readonly Person[]; fixed: boolean; /** What everybody holds, by person. Only on this page: in the lobby everybody knows. */ holds: ReadonlyMap<string, string>; /** Whether they sit at this device */ mine(person: string): boolean; /** null: at one screen */ room: { /** '' until the server has said it */ code: string } | null; /** Has just come */ arrived: string | null; second: boolean; most: number; kind: DeviceKind; /** null: there is nothing to switch */ full: Full | null; /** Only from the home screen */ home: boolean; /** Somebody plays with the keyboard already */ keys: boolean; /** Something about the bots was chosen */ changed(): void }
export function startScreen(state: StartState, ways: Ways): Screen {
  const { people, choosing, awaited, bots, fixed, most, kind, room } = state, mine = people.filter((p) => state.mine(p.id)), words = t().ui.start, who = people.length + choosing.length;
  const count: Bots = { people: who, bots: bots.length, most, changed: state.changed };
  // One bot more for whoever presses an empty place
  const free = (): HTMLElement => (mine.length ? make('button.place.free', { type: 'button', tabIndex: -1, ariaLabel: t().ui.rules.moreBots, onclick: () => turnBots(count, 1) }, icon('place')) : make('div.place.free', {}, icon('place')));
  const places = make('div.places', {}, ...people.map((p) => { const place = placeOf(p, !fixed && state.mine(p.id), ways, state.holds.get(p.id)); place.classList.toggle('arrived', p.id === state.arrived); return place; }), ...choosing.map((p) => { const place = placeOf(p, false, ways); place.classList.add('choosing'); return place; }), ...bots.map((p) => placeOf(p, false, ways)),
    ...Array.from({ length: Math.max(0, most - who - bots.length) }, free));
  const waits = awaited.length > 0;
  const fight = waits ? plate('fight', waitsFor(awaited), ways.fight) : mine.length ? plate('fight', words.fight, ways.fight, glyph(kind, 'ok')) : null;
  fight?.classList.add(waits ? 'waits' : 'big');
  if (fight && !waits) mustHold(fight, kind);
  const change = (action: 'person' | 'back', word: string): HTMLElement => make('span', {}, glyph(kind, action), word);
  const tips = !fixed && mine.length ? make('p.tips', {}, ...(kind === 'touch' ? [words.tapChange] : [change('person', words.own), change('back', words.leave)])) : null;
  const joins = !fixed && who < most ? make('p.joins', {}, make('b', {}, mine.length ? words.also : words.joins), make('span', {}, glyph('pad', 'any'), words.byPad), state.keys ? null : make('span', {}, glyph('keys', 'any'), words.byKeys), state.second ? plate('second', words.second, ways.second) : null) : null;
  const join = make('button.join', { type: 'button', tabIndex: -1 }, isTouch() ? words.joinTouch : words.join);
  join.onclick = () => ways.join(isTouch());
  return {
    first: fight ?? undefined,
    element: make(room ? 'section.start.in-room' : 'section.start', {},
      make('h1', {}, t().title),
      room && roomRow(room.code, { invite: ways.invite, leave: ways.leaveRoom }),
      places, joins, tips,
      mine.length ? botsRow(count) : null,
      fight ? null : join,
      fight && make('div.row', {}, fight),
      make('div.row', {},
        !fixed && !room && plate('online', t().ui.rooms.title, ways.online), plate('rules', words.rules, ways.rules), plate('how', words.how, ways.how), plate('settings', words.settings, ways.settings),
        state.full && plate('full', `${t().ui.settings.full}: ${fullState(state.full)}`, state.full.toggle), state.home && plate('home', t().ui.settings.full, ways.home),
        away(ways))),
  };
}
function placeOf(p: Person, own: boolean, ways: Ways, holds?: string): HTMLElement {
  const shield = own ? make('button.shield', { type: 'button', tabIndex: -1, onclick: () => ways.recolor(p.id) }, icon('shield', p.color)) : make('div.shield', {}, icon('shield', p.color));
  const name = fitted<HTMLElement>(own ? make('button.name', { type: 'button', tabIndex: -1, onclick: () => ways.person(p.id) }, p.name) : make('div.name', {}, p.bot ? t().ui.start.bot : p.name));
  if (own) { shield.dataset['go'] = `color-${p.id}`; name.dataset['go'] = `name-${p.id}`; }
  return make(p.bot ? 'div.place.bot' : 'div.place', {}, shield, name, holds ? make('small.holds', {}, holds) : null);
}

export interface Row { person: Person; wins: number }
export interface EndState { winner: Person | null; rows: readonly Row[]; deeds: readonly { label: string; value: string }[]; kind: DeviceKind }
export function endScreen({ winner, rows, deeds, kind }: EndState, ways: Ways): Screen {
  const words = t().ui.end, again = plate('again', words.again, ways.fight, glyph(kind, 'ok')), title = make('h2', {}, winner ? fill(words.wins, { name: winner.name }) : t().ui.round.nobody);
  if (winner) inColor(title, winner.color);
  again.classList.add('big');
  mustHold(again, kind);
  return {
    first: again,
    element: make('section.end', {},
      make('div.head', {}, icon('laurel'), title),
      make('ol.ranks', {}, ...rows.map(({ person, wins }) => make('li', {}, icon('shield', person.color), nameTag(person.name), make('b', {}, String(wins))))),
      deeds.length ? make('dl.deeds', {}, ...deeds.map(({ label, value }) => make('div', {}, make('dt', {}, label), make('dd', {}, value)))) : null,
      make('div.row', {}, again, plate('menu', words.menu, ways.toMenu), away(ways))),
  };
}

const namesOf = (people: readonly Person[]): string => people.map((p) => p.name).join(', ');
/** Who still chooses their figure */
export const waitsFor = (people: readonly Person[]): string => (people.length > 2 ? fill(t().ui.start.waitsMany, { n: people.length }) : fill(t().ui.start.waits, { name: namesOf(people) }));
export function withoutScreen(missing: readonly Person[], yes: () => void, no: () => void): Screen {
  const words = t().ui.pause, name = namesOf(missing), wait = plate('wait', words.wait, no);
  return {
    first: wait, back: no,
    element: make('section.pause', {}, make('h2', {}, fill(words.sure, { name })), make('p.gone', {}, fill(words.dies, { name })), make('div.column', {}, wait, plate('yes', fill(words.without, { name }), yes))),
  };
}
/** Whoever goes back on the first page is asked: nobody loses their place with one press */
export function leaveScreen(person: Person, yes: () => void, no: () => void): Screen {
  const words = t().ui.start, stay = plate('stay', words.stay, no);
  return { first: stay, back: no, element: make('section.pause', {}, make('h2', {}, words.sure), make('p.gone', {}, icon('shield', person.color), nameTag(person.name)), make('div.column', {}, stay, plate('out', words.leave, yes))) };
}
/** iPhones give the whole screen only to what is on the home screen */
export function homeScreen(close: () => void): Screen {
  const words = t().ui.home, done = plate('done', t().ui.settings.done, close);
  return { first: done, back: close, element: make('section.pause', {}, make('h2', {}, words.title), make('p', {}, words.share), make('p', {}, words.add), done) };
}
/** The same people have opened the game a second time, nobody has done anything for long, or the room does not let us in. room: without a lobby, where the way out is the first page. */
export type Elsewhere = 'moved' | 'closed' | 'refused';
export function movedScreen(why: Elsewhere, here: () => void, ways: Ways, room: boolean): Screen {
  const words = t().ui.online, play = plate('here', why === 'moved' ? words.here : words.again, here);
  return { first: play, element: make('section.pause', {}, make('h2', {}, words[why]), make('div.column', {}, play, room ? plate('leave-room', t().ui.rooms.leave, ways.leaveRoom) : away(ways))) };
}
export function pauseScreen(missing: readonly Person[], kind: DeviceKind, ways: Ways, room = false): Screen {
  const words = t().ui.pause, on = missing.length ? plate('without', fill(words.without, { name: namesOf(missing) }), ways.without) : plate('on', words.on, ways.goOn, glyph(kind, 'ok'));
  const how = plate('how', t().ui.start.how, ways.how);
  return {
    // Somebody dies if the others go on without them, so that is never what is chosen, and no button leads there by itself
    ...(missing.length ? { first: how } : { first: on, back: ways.goOn, pause: ways.goOn }),
    element: make('section.pause', {},
      make('h2', {}, words.title),
      ...missing.map((p) => make('p.gone', {}, icon('shield', p.color), fill(words.gone, { name: p.name }))),
      missing.length ? make('p.more', {}, words.comes) : null,
      make('div.column', {}, on, how, plate('settings', t().ui.start.settings, ways.settings), plate('menu', words.end, ways.toMenu), room && plate('leave-room', t().ui.rooms.leave, ways.leaveRoom), away(ways))),
  };
}
