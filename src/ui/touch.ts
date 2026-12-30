/** Fingers in the fight: the left half walks wherever the thumb is put down, on the right are the hands, throwing, rolling, jumping on and blocking. */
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

  const button = (name: string, picture: string, set: (on: boolean) => void): HTMLElement => {
    const e = make('div.finger', { className: `finger ${name}` }, icon(picture));
    const release = (): void => { set(false); e.classList.remove('down'); };
    e.addEventListener('pointerdown', (p) => { e.setPointerCapture(p.pointerId); set(true); e.classList.add('down'); });
    e.addEventListener('pointerup', release);
    e.addEventListener('pointercancel', release);
    return e;
  };
  letGo();
  return make('div.fingers', {}, half,
    button('hand-left', 'fist', (on) => { fingers.hand[0] = on; }), button('hand-right', 'fist', (on) => { fingers.hand[1] = on; }),
    button('throw-left', 'throw', (on) => { fingers.throw[0] = on; }), button('throw-right', 'throw', (on) => { fingers.throw[1] = on; }),
    button('roll', 'roll', (on) => { fingers.roll = on; }), button('jump', 'jump', (on) => { fingers.jump = on; }), button('block', 'block', (on) => { fingers.block = on; }));
}

/** Where the buttons are, in pixels: only looked at again when the window has changed */
let known = { size: '', at: [] as { e: Element; x: number; y: number; half: number }[] };
/** A button below which somebody stands is pale. all: where they are on the screen, null if nothing is drawn. wide: how many pixels from their middle. */
export function showBelow(buttons: HTMLElement, all: readonly ({ x: number; y: number } | null)[], wide: number): void {
  const size = `${innerWidth} ${innerHeight}`;
  if (known.size !== size) known = { size, at: [...buttons.querySelectorAll('.finger')].map((e) => { const r = e.getBoundingClientRect(); return { e, x: r.x + r.width / 2, y: r.y + r.height / 2, half: r.width / 2 }; }) };
  for (const { e, x, y, half } of known.at) e.classList.toggle('pale', all.some((p) => p && Math.hypot(p.x - x, p.y - y) < half + wide));
}
