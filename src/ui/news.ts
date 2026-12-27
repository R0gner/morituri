/** One line for a moment, above everything: somebody has come or gone. */
import type { Person } from '../sim';
import { icon, make } from './dom';

const LASTS = 2.6;
export class News {
  readonly element = make('div.news', { hidden: true });
  private left = 0;
  constructor() { this.element.setAttribute('role', 'status'); }
  /** person: whom it is about */
  say(text: string, person?: Person): void {
    this.element.replaceChildren(...(person ? [icon('shield', person.color)] : []), make('span', {}, text));
    this.element.hidden = false;
    this.left = LASTS;
  }
  pass(seconds: number): void {
    if (this.left <= 0) return;
    this.left -= seconds;
    if (this.left <= 0) this.element.hidden = true;
  }
}
