/**
 * #lab: everything one by one, in the light of the game and with its movements. Made for a phone on its side, for fingers.
 * #lab=<id> opens one, &t=<seconds> stops it there: the address always says what is seen, so it can be sent to somebody.
 * It finds every lab.ts in the folders by itself: `export const items: LabItem[]`. Names are in src/i18n, by what sorted() says.
 */
import { address } from './address';
import { t } from './i18n';
import type { From, LabItem, LabView } from './labitem';
import { sorted, THINGS, type Thing } from './labsort';

const FOUND = import.meta.glob<{ items: LabItem[] }>('./*/**/lab.ts');
const FIRST = 'strike-spear', PICTURE = 1 / 60, SPEEDS = [1, 0.5, 0.25], SPEED_NAMES = ['1/1', '1/2', '1/4'];
const VIEWS: readonly From[] = ['above', 'front', 'side', 'behind'];

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};

/** Back into the game */
const leave = (): void => { location.hash = ''; location.reload(); };
const padLeaves = (): boolean => { try { return navigator.getGamepads().some((p) => p?.buttons[9]?.pressed); } catch { return false; } };

export async function openLab(place: HTMLElement): Promise<void> {
  const items = (await Promise.all(Object.values(FOUND).map((load) => load()))).flatMap((m) => m.items), words = t().lab;
  const moveName = (move: string): string => words.moves[move] ?? move, nameOf = (i: LabItem): string => { const { thing, move } = sorted(i); return `${words.things[thing]}: ${moveName(move)}`; };
  const button = (textContent: string, onclick: () => void, ariaLabel = textContent): HTMLButtonElement => make('button', { type: 'button', textContent, onclick, ariaLabel });

  const middle = make('main'), slider = make('input', { type: 'range', min: '0', step: '0.001', ariaLabel: words.time }), clock = make('output');
  const play = button('', () => setPlaying(!playing)), slower = button(SPEED_NAMES[0]!, () => { speed = (speed + 1) % SPEEDS.length; slower.textContent = SPEED_NAMES[speed]!; }, words.speed);
  const step = (much: number): void => { setPlaying(false); setTime(time + much); };
  const footer = make('footer', {}, play, button('-1', () => step(-PICTURE), words.before), slider, button('+1', () => step(PICTURE), words.after), clock, slower);
  const choose = button('', () => { sheet.hidden = !sheet.hidden; if (!sheet.hidden) list(item ? sorted(item).thing : 'spear'); });
  const views = make('div', { className: 'views' }, ...VIEWS.map((from) => button(words[from], () => view?.look?.(from))));
  const things = make('nav', { className: 'things' }), moves = make('nav', { className: 'moves' }), sheet = make('div', { className: 'choose', hidden: true }, things, moves);
  const lab = make('div', { className: 'lab' }, middle, make('header', {}, button(words.back, leave), choose), views, footer, sheet);
  place.replaceChildren(lab);

  let item: LabItem | null = null, view: LabView | null = null, time = 0, playing = true, opening = 0, speed = 0, told = '';
  const setPlaying = (on: boolean): void => { playing = on; play.textContent = on ? words.stop : words.play; };
  const setTime = (next: number): void => { time = Math.min(item?.length ?? 0, Math.max(0, next)); };
  slider.oninput = () => { setPlaying(false); setTime(Number(slider.value)); };

  /** First what is in the hands, then what is done with it */
  const list = (thing: Thing): void => {
    const there = new Set(items.map((i) => sorted(i).thing)), mine = items.filter((i) => sorted(i).thing === thing);
    things.replaceChildren(...THINGS.filter((name) => there.has(name)).map((name) => { const b = button(words.things[name], () => list(name)); b.setAttribute('aria-pressed', String(name === thing)); return b; }));
    moves.replaceChildren(...mine.map((i) => { const a = make('a', { href: `#lab=${i.id}`, textContent: moveName(sorted(i).move), onclick: () => { sheet.hidden = true; } }); a.toggleAttribute('aria-current', i === item); return a; }));
    moves.scrollTop = 0;
    // Where somebody is now, they want to go on
    for (const e of [things.querySelector('[aria-pressed="true"]'), moves.querySelector('[aria-current]')]) e?.scrollIntoView({ block: 'nearest' });
  };
  const open = async (): Promise<void> => {
    const wanted = address(), mine = ++opening, next = items.find((i) => i.id === wanted.get('lab')) ?? items.find((i) => i.id === FIRST) ?? items[0] ?? null, at = wanted.get('t');
    view?.close();
    item = view = null;
    if (!next) { middle.textContent = words.nothing; return; }
    choose.textContent = nameOf(next);
    const opened = await next.open(middle);
    // Something else has been chosen in the meantime
    if (mine !== opening) { opened.close(); return; }
    item = next;
    view = opened;
    setTime(Number(at ?? 0) || 0);
    slider.max = String(next.length);
    footer.hidden = !next.length;
    views.hidden = !opened.look;
    // A list of buttons begins below the bar, a picture fills everything
    lab.classList.toggle('page', !opened.look);
    setPlaying(at === undefined);
  };
  /** The address of exactly this picture */
  const tell = (): void => {
    const now = item && `#lab=${item.id}${playing || !item.length ? '' : `&t=${time.toFixed(2)}`}`;
    if (!now || now === told) return;
    told = now;
    history.replaceState(history.state, '', now);
  };
  addEventListener('keydown', (e) => { if (e.code === 'Escape') leave(); });
  addEventListener('hashchange', () => void open());
  let quiet = 0;

  let last = performance.now();
  const picture = (now: number): void => {
    const seconds = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (padLeaves()) { leave(); return; }
    if (item && view) {
      if (playing && item.length) time = (time + seconds * SPEEDS[speed]!) % item.length;
      slider.value = String(time);
      clock.textContent = time.toFixed(2);
      view.at(time, playing);
      // Browsers do not like it for every picture
      quiet += seconds;
      if (quiet > 0.4) { quiet = 0; tell(); }
    }
    requestAnimationFrame(picture);
  };
  requestAnimationFrame(picture);
  await open();
}
