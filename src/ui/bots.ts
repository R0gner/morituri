/** Bots on the first page: how many and how strong, with one press each. The same two options as on the page of the rules. */
import { t } from '../i18n';
import type { Grade } from '../sim';
import { icon, make } from './dom';
import { plate, setTurn } from './menu';
import { choose, options } from './options';

const GRADES: readonly Grade[] = ['easy', 'middle', 'hard'];
/** So many fight at least */
const LEAST = 2;

/** What `fill` has to be for one bot more or fewer. null: that cannot be done. */
export function fillFor(people: number, bots: number, by: 1 | -1, most: number): number | null {
  const all = people + bots + by;
  if (bots + by < 0 || all > most || all < LEAST) return null;
  return bots + by ? all : 0;
}
export interface Bots { people: number; bots: number; most: number; changed(): void }
export function turnBots({ people, bots, most, changed }: Bots, by: 1 | -1): void {
  const fill = fillFor(people, bots, by, most);
  if (fill === null) return;
  choose({ fill });
  changed();
}

export function botsRow(state: Bots): HTMLElement {
  const words = t().ui.rules, { people, bots, most, changed } = state;
  const side = (by: 1 | -1): HTMLButtonElement => {
    const e = make('button.turn', { type: 'button', tabIndex: -1, onclick: (c: Event) => { c.stopPropagation(); turnBots(state, by); } }, icon(by < 0 ? 'minus' : 'plus'));
    e.setAttribute('aria-label', by < 0 ? words.fewer : words.moreBots);
    e.classList.toggle('none', fillFor(people, bots, by, most) === null);
    return e;
  };
  const count = make('div.choice', { onclick: () => turnBots(state, 1) }, make('span.label', {}, words.bots), side(-1), make('span.value', {}, String(bots)), side(1));
  count.dataset['go'] = 'bots';
  setTurn(count, (by) => turnBots(state, by));
  const turn = (by: 1 | -1): void => { choose({ grade: GRADES[(GRADES.indexOf(options.grade) + by + GRADES.length) % GRADES.length]! }); changed(); };
  const grade = plate('grade', words[options.grade], () => turn(1));
  setTurn(grade, turn);
  return make('div.row.bots', {}, count, grade);
}
