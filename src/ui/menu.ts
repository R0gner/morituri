/** Screens above the picture, one on top of the other. All that can be chosen has data-go: a direction leads there, one button does it, a finger or the mouse as well. */
import type { What } from '../input';
import { make } from './dom';
import { Mouse } from './mouse';

export interface Screen {
  element: HTMLElement;
  /** Where one begins, else the first */
  first?: HTMLElement;
  /** The back button. Without it nothing happens. */
  back?(): void;
  /** Escape on the keyboard, else the same as back: where the back button takes away a letter first */
  quit?(): void;
  /** The pause button, else the same as back */
  pause?(): void;
  /** A button that means something only here. false: it does not. */
  press?(what: What): boolean;
}
/** Something with more than two sides: left and right change it, as long as it is chosen */
const turns = new WeakMap<HTMLElement, (by: 1 | -1) => void>();
export const setTurn = (e: HTMLElement, turn: (by: 1 | -1) => void): void => { turns.set(e, turn); };

/** Seconds in which a page that has just come up takes no press: it was meant for what was there before */
const YOUNG = 0.5;
const FAR = 3;
export class Menu {
  readonly element = make('div.menu', { hidden: true });
  private screens: Screen[] = [];
  private chosen: HTMLElement | null = null;

  private readonly mouse = new Mouse((below) => {
    const to = this.element.contains(below) ? below.closest<HTMLElement>('[data-go]') : null;
    if (to && to !== this.chosen) this.choose(to);
  });

  /** How long the page on top has been there. Going back to one that was there already does not count as new. */
  private age = 0;
  get young(): boolean { return this.age < YOUNG; }
  pass(seconds: number): void { this.age += seconds; }

  /** Taps do not count now */
  deaf = false;

  constructor() {
    this.element.addEventListener('click', (e) => { if (this.deaf && e.isTrusted) e.stopPropagation(); }, true);
    // The keyboard goes its own way through the menu, the browser must not have one as well
    this.element.addEventListener('pointerup', (e) => { if (!(e.target instanceof HTMLInputElement)) (document.activeElement as HTMLElement | null)?.blur(); });
  }
  get open(): boolean { return !!this.screens.length; }
  get top(): Screen | null { return this.screens[this.screens.length - 1] ?? null; }

  /** What is chosen, by its data-go */
  get at(): string | null { return this.chosen?.dataset['go'] ?? null; }
  /** Somebody presses something that is no mouse */
  pressed(): void { this.mouse.rest(); }
  /** For so long nothing counts. ready: how much of it is over, 0 to 1. The plates are pale and fill up. */
  waits(deaf: boolean, ready: number): void {
    this.deaf = deaf;
    this.element.classList.toggle('deaf', deaf);
    if (deaf) this.element.style.setProperty('--ready', ready.toFixed(3));
  }
  /** How much of the ring on what begins is full, 0 to 1 */
  ring(part: number): void { (this.top?.first ?? this.chosen)?.style.setProperty('--held', String(part)); }

  /** Instead of all that are open */
  show(screen: Screen | null): void { this.age = 0; this.screens = screen ? [screen] : []; this.draw(); }
  push(screen: Screen): void { this.age = 0; this.screens.push(screen); this.draw(); }
  has(screen: Screen | null): boolean { return !!screen && this.screens.includes(screen); }
  /** Wherever it is in the stack */
  remove(screen: Screen): void {
    if (!this.has(screen)) return;
    this.screens = this.screens.filter((s) => s !== screen);
    this.draw();
  }
  pop(): void { this.screens.pop(); this.draw(); }
  /** The same screen with something else in it. What was chosen stays chosen, by its data-go, unless the first one is new. */
  replace(old: Screen, screen: Screen): void {
    const at = this.screens.indexOf(old), begin = screen.first?.dataset['go'], news = begin && !old.element.querySelector(`[data-go="${begin}"]`), go = news ? undefined : this.chosen?.dataset['go'];
    if (at < 0) return;
    this.screens[at] = screen;
    if (at < this.screens.length - 1) return;
    this.draw(go);
  }

  /** Escape */
  quit(): void { const { top } = this; (top?.quit ?? top?.back)?.(); }
  command(what: What): void {
    const { top } = this;
    if (!top || top.press?.(what)) return;
    // Whoever types goes on to the buttons
    if ((what === 'up' || what === 'down') && document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    switch (what) {
      case 'ok': this.chosen?.click(); return;
      case 'back': top.back?.(); return;
      case 'pause': (top.pause ?? top.back)?.(); return;
      case 'left': case 'right': {
        const turn = this.chosen && turns.get(this.chosen);
        if (turn) turn(what === 'left' ? -1 : 1);
        else this.go(what);
        return;
      }
      case 'up': case 'down': this.go(what); return;
      default:
    }
  }

  private draw(go?: string): void {
    const { top } = this;
    this.element.hidden = !top;
    this.element.replaceChildren(...(top ? [top.element] : []));
    this.chosen = null;
    if (!top) return;
    const all = this.all();
    this.choose(all.find((e) => go && e.dataset['go'] === go) ?? top.first ?? all[0] ?? null);
  }
  private all(): HTMLElement[] { return Array.from(this.element.querySelectorAll<HTMLElement>('[data-go]')).filter((e) => e.offsetParent && !(e as HTMLButtonElement).disabled); }
  private choose(e: HTMLElement | null): void {
    this.chosen?.classList.remove('on');
    this.chosen = e;
    e?.classList.add('on');
  }
  /** The nearest in this direction. What lies beside it counts as further away. */
  private go(way: 'up' | 'down' | 'left' | 'right'): void {
    if (!this.chosen?.isConnected) { this.choose(this.all()[0] ?? null); return; }
    // Rows whose value left and right change are gone through one after the other, however many stand side by side
    if (way === 'up' || way === 'down') {
      const all = this.all(), beside = all[(all.indexOf(this.chosen) + (way === 'up' ? -1 : 1) + all.length) % all.length]!;
      if (turns.has(this.chosen) || (way === 'up' && turns.has(beside))) { this.choose(beside); return; }
    }
    const a = this.chosen.getBoundingClientRect(), across = way === 'left' || way === 'right', sign = way === 'left' || way === 'up' ? -1 : 1;
    let best: HTMLElement | null = null, least = Infinity;
    for (const e of this.all()) {
      const b = e.getBoundingClientRect(), dx = (b.left + b.right - a.left - a.right) / 2, dy = (b.top + b.bottom - a.top - a.bottom) / 2;
      const along = (across ? dx : dy) * sign;
      // Next to each other is only what does not overlap in that direction
      const gap = across ? (sign > 0 ? b.left - a.right : a.left - b.right) : (sign > 0 ? b.top - a.bottom : a.top - b.bottom);
      if (e === this.chosen || along <= 0 || gap < -4) continue;
      const beside = across ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
      const far = along + beside * FAR + Math.abs(across ? dy : dx) * 0.1;
      if (far < least) { least = far; best = e; }
    }
    // At the end of a list it goes on at the other end
    if (!best && !across) best = this.all().filter((e) => e !== this.chosen).sort((c, d) => (c.getBoundingClientRect().top - d.getBoundingClientRect().top) * sign)[0] ?? null;
    if (best) this.choose(best);
  }
}

/** A plate of bronze that does something */
export function plate(go: string, label: string, onclick: () => void, extra?: Node | null): HTMLButtonElement {
  const e = make('button.plate', { type: 'button', tabIndex: -1, onclick }, extra, make('span', {}, label));
  e.dataset['go'] = go;
  return e;
}
