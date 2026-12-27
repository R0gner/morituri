/** A phone or tablet held upright: the arena is wide, so there is only one thing to do. */
import { t } from '../i18n';
import { icon, make } from './dom';
import { plate } from './menu';

export class Upright {
  readonly element = make('div.upright', { hidden: true });
  /** A computer with a narrow window has a mouse, and is no phone */
  private readonly held = matchMedia('(pointer: coarse) and (orientation: portrait)');

  /** fill: goes to full screen on its side, null: cannot be done here. leave: back to the lobby. */
  constructor(private readonly fill: (() => void) | null, private readonly leave: (() => void) | null, turned: () => void) {
    this.draw();
    this.held.addEventListener('change', () => { this.draw(); turned(); });
  }
  get on(): boolean { return this.held.matches; }

  private draw(): void {
    const words = t().ui.upright;
    this.element.hidden = !this.on;
    if (!this.on) { this.element.replaceChildren(); return; }
    this.element.replaceChildren(icon('sideways'), make('p', {}, words.hold), ...[this.fill && plate('sideways', words.fill, this.fill), this.leave && plate('leave', t().back, this.leave, icon('leave'))].filter((e) => !!e));
  }
}
