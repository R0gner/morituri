/**
 * #lab: everything one by one. A list on the left, the thing in the middle, a slider for its time.
 * #lab=<id> opens one, &t=<seconds> stops it there. It finds every lab.ts in the folders by itself: `export const items: LabItem[]`.
 */
import { address } from './address';
import { t } from './i18n';
import type { LabItem, LabView } from './labitem';

const FOUND = import.meta.glob<{ items: LabItem[] }>('./*/**/lab.ts');

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};

/** Back into the game */
const leave = (): void => { location.hash = ''; location.reload(); };
const padLeaves = (): boolean => { try { return navigator.getGamepads().some((p) => p?.buttons[9]?.pressed); } catch { return false; } };

export async function openLab(place: HTMLElement): Promise<void> {
  const items = (await Promise.all(Object.values(FOUND).map((load) => load()))).flatMap((m) => m.items);
  const nav = make('nav', {}, make('button', { textContent: t().lab.back, onclick: leave }), make('strong', { textContent: t().lab.title })), middle = make('main');
  const slider = make('input', { type: 'range', min: '0', step: '0.001', ariaLabel: t().lab.time }), clock = make('output'), play = make('button');
  place.replaceChildren(make('div', { className: 'lab' }, nav, middle, make('footer', {}, play, slider, clock)));

  let item: LabItem | null = null, view: LabView | null = null, time = 0, playing = true, opening = 0;
  const setPlaying = (on: boolean): void => { playing = on; play.textContent = on ? t().lab.stop : t().lab.play; };
  play.onclick = () => setPlaying(!playing);
  slider.oninput = () => { time = Number(slider.value); setPlaying(false); };

  for (const group of new Set(items.map((i) => i.group))) {
    nav.append(make('h2', { textContent: group }), ...items.filter((i) => i.group === group).map((i) => make('a', { href: `#lab=${i.id}`, textContent: i.id })));
  }
  const open = async (): Promise<void> => {
    const wanted = address(), mine = ++opening, next = items.find((i) => i.id === wanted.get('lab')) ?? items[0] ?? null, at = wanted.get('t');
    view?.close();
    item = view = null;
    for (const a of nav.querySelectorAll('a')) a.toggleAttribute('aria-current', a.textContent === next?.id);
    if (!next) { middle.textContent = t().lab.nothing; return; }
    const opened = await next.open(middle);
    // Something else has been chosen in the meantime
    if (mine !== opening) { opened.close(); return; }
    item = next;
    view = opened;
    time = Number(at ?? 0);
    slider.max = String(next.length);
    slider.disabled = play.disabled = !next.length;
    setPlaying(at === undefined);
  };
  addEventListener('keydown', (e) => { if (e.code === 'Escape') leave(); });
  addEventListener('hashchange', () => void open());

  let last = performance.now();
  const picture = (now: number): void => {
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (padLeaves()) { leave(); return; }
    if (item && view) {
      if (playing && item.length) time = (time + seconds) % item.length;
      slider.value = String(time);
      clock.textContent = time.toFixed(2);
      view.at(time, playing);
    }
    requestAnimationFrame(picture);
  };
  requestAnimationFrame(picture);
  await open();
}
