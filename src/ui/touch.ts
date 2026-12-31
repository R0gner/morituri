/** Fingers in the fight: the left half walks wherever the thumb is put down, on the right are the six buttons. The thumb slides from the block to the strike and back. */
import { fingers, letGo } from '../input';
import { icon, make } from './dom';

/** Pixels of the thumb for full speed */
const FAR = 42;

export function touchButtons(): HTMLElement {
  const knob = make('div.knob'), ring = make('div.ring', { hidden: true }, knob), half = make('div.half', {}, ring);
  let id = -1, x = 0, y = 0;
  const stop = (e: PointerEvent): void => { if (e.pointerId !== id) return; id = -1; ring.hidden = true; fingers.moveX = fingers.moveY = 0; };
  half.addEventListener('pointerdown', (e) => {
    if (id >= 0 && !ring.hidden) return;
    ({ pointerId: id, clientX: x, clientY: y } = e);
    half.setPointerCapture(id);
    ring.hidden = false;
    ring.style.transform = `translate(${x}px, ${y}px)`;
    knob.style.transform = '';
  });
  half.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x, dy = e.clientY - y, far = Math.hypot(dx, dy), much = Math.max(1, far / FAR);
    knob.style.transform = `translate(${dx / much}px, ${dy / much}px)`;
    // A thumb that only rests does not walk
    const on = far > 8 ? 1 : 0;
    fingers.moveX = (dx / FAR / much) * on;
    fingers.moveY = (dy / FAR / much) * on;
  });
  half.addEventListener('pointerup', stop);
  half.addEventListener('pointercancel', stop);

  type Name = 'strike' | 'block' | 'throw' | 'take' | 'roll' | 'jump';
  const button = (name: Name, picture: string): HTMLElement => make('div.finger', { className: `finger ${name}` }, icon(picture));
  const press = (e: HTMLElement, name: Name, on: boolean): void => { fingers[name] = on; e.classList.toggle('down', on); };
  /** One finger is on one of these at a time, and may go over to another one without being lifted */
  const together = (...all: (readonly [Name, HTMLElement])[]): HTMLElement[] => {
    for (const [first, e] of all) {
      let now = first;
      const go = (to: Name | null): void => { for (const [name, other] of all) if (name === now || name === to) press(other, name, name === to); if (to) now = to; };
      e.addEventListener('pointerdown', (p) => { e.setPointerCapture(p.pointerId); go(first); });
      e.addEventListener('pointermove', (p) => {
        if (!fingers[now]) return;
        const over = all.find(([, other]) => { const r = other.getBoundingClientRect(); return Math.hypot(p.clientX - r.x - r.width / 2, p.clientY - r.y - r.height / 2) < r.width / 2; });
        if (over && over[0] !== now) go(over[0]);
      });
      for (const type of ['pointerup', 'pointercancel'] as const) e.addEventListener(type, () => go(null));
    }
    return all.map(([, e]) => e);
  };
  letGo();
  return make('div.fingers', {}, half,
    ...together(['block', button('block', 'block')], ['strike', button('strike', 'sword')]),
    ...([['throw', 'throw'], ['take', 'take'], ['roll', 'roll'], ['jump', 'jump']] as const).flatMap(([name, picture]) => together([name, button(name, picture)])));
}
/** Picking up is only there when something is near, and jumping on when somebody is down */
export function showUseful(buttons: HTMLElement, takes: boolean, jumps: boolean): void {
  for (const [name, on] of [['take', takes], ['jump', jumps]] as const) {
    const e = buttons.querySelector(`.finger.${name}`)!;
    // What is held stays there until it is let go
    e.classList.toggle('off', !on && !e.classList.contains('down'));
  }
}

/** Where the buttons are, in pixels: only looked at again when the window has changed */
let known = { size: '', at: [] as { e: Element; x: number; y: number; half: number }[] };
/** A button below which somebody stands is pale. all: where they are on the screen, null if nothing is drawn. wide: how many pixels from their middle. */
export function showBelow(buttons: HTMLElement, all: readonly ({ x: number; y: number } | null)[], wide: number): void {
  const size = `${innerWidth} ${innerHeight}`;
  if (known.size !== size) known = { size, at: [...buttons.querySelectorAll('.finger')].map((e) => { const r = e.getBoundingClientRect(); return { e, x: r.x + r.width / 2, y: r.y + r.height / 2, half: r.width / 2 }; }) };
  for (const { e, x, y, half } of known.at) e.classList.toggle('pale', all.some((p) => p && Math.hypot(p.x - x, p.y - y) < half + wide));
}
