/**
 * #lab=speed: how quickly this device draws. A fight that is always the same, eight bots in the sands, and then the numbers to be copied.
 * Nothing is sent anywhere. Each measurement gets a page of its own, so that nothing of the one before is left on the graphics chip: what
 * is still to be done and what came out stands in the session of the tab. &seconds=<n> for a shorter one, ?renderer= as in the game.
 */
import { address } from './address';
import { Game } from './game';
import { t } from './i18n';
import { Devices, isWay } from './input';
import { withBots } from './people';
import { reported } from './report';
import { allRuns, isSoft, isTwice, threeOf, told, type Device, type Measured, type Result, type Run } from './speedtext';
import { options } from './ui/options';
import { createView, settings } from './view';
import { take, versions } from './view/versions';

/** Seconds: the first pictures after the shaders are not counted. How long the idle screen is looked at, in pictures. */
const SECONDS = 30, GIVES_UP = 180, SETTLES = 2, IDLE = 60, STORED = 'morituri-speed';
interface Plan { runs: Run[]; done: Result[] }

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const picture = (): Promise<number> => new Promise((done) => { requestAnimationFrame(done); });

function planned(): Plan {
  try { const { runs, done } = JSON.parse(sessionStorage.getItem(STORED) ?? '{}') as Partial<Plan>; return { runs: runs ?? [], done: done ?? [] }; } catch { return { runs: [], done: [] }; }
}
function plan(next: Plan): boolean { try { sessionStorage.setItem(STORED, JSON.stringify(next)); return true; } catch { return false; } }

export async function openSpeed(stage: HTMLElement, signs: HTMLElement): Promise<void> {
  const words = t().speed, devices = new Devices(null);
  let buttons: HTMLButtonElement[] = [], on = true;
  const button = (textContent: string, onclick: () => void): HTMLButtonElement => make('button', { type: 'button', textContent, onclick });
  const leave = (): void => { plan({ runs: [], done: [] }); location.hash = '#lab'; location.reload(); };
  const show = (...parts: Node[]): void => {
    const page = make('div', { className: 'lab page speed' }, ...parts);
    buttons = [...page.querySelectorAll('button')];
    signs.replaceChildren(page);
    buttons[0]?.focus();
  };
  // One device for all: whoever holds a controller goes through the buttons with it
  let last = performance.now();
  const listen = (now: number): void => {
    for (const { what } of devices.commands(Math.max(0, now - last) / 1000)) {
      if (what === 'back' || what === 'pause') { leave(); return; }
      const here = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (isWay(what)) buttons[(Math.max(0, here) + (what === 'down' || what === 'right' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
      if (what === 'ok') (buttons[here] ?? buttons[0])?.click();
    }
    last = now;
    if (on) requestAnimationFrame(listen);
  };
  requestAnimationFrame(listen);

  const begin = (runs: Run[]): void => { void go({ runs, done: [] }); };
  const starts = (): HTMLButtonElement[] => [
    button(words.once, () => begin([{ renderer: address().get('renderer') ?? '', body: null }])),
    button(words.compare, () => begin(allRuns(versions.get('fighter') ?? []))),
    button(words.leave, leave),
  ];
  const go = async ({ runs, done }: Plan): Promise<void> => {
    const [run, ...rest] = runs;
    if (!run) return;
    const result: Result = { run, measured: null };
    // If the page does not live through it, the next one goes on behind it
    const kept = plan({ runs: rest, done: [...done, result] });
    const left = make('output');
    signs.replaceChildren(make('div', { className: 'lab-measures' }, `${words.measures} ${done.length + 1} / ${done.length + runs.length} `, left));
    buttons = [];
    on = false;
    try { result.measured = await measure(stage, run, (seconds) => { left.textContent = String(Math.ceil(seconds)); }, () => { for (const { what } of devices.commands(0)) if (what === 'back' || what === 'pause') leave(); }); } catch (e) { console.warn('Not measured:', e); }
    const all = [...done, result], next = rest.filter((r) => !isTwice(r, all));
    plan({ runs: next, done: all });
    if (kept) { location.reload(); return; }
    stage.replaceChildren();
    on = true;
    requestAnimationFrame(listen);
    await finish(all);
  };
  const finish = async (done: readonly Result[]): Promise<void> => {
    const text = told(await deviceOf(), done, words), says = make('p', { role: 'status' }), pre = make('pre', { textContent: text });
    const copy = button(words.copy, () => { void copied(text, pre).then((there) => { says.textContent = there ? words.copied : words.notCopied; }); });
    // Before the first measurement: what it is, and what is known without one
    show(make('main', {}, ...(done.length ? [] : [make('h1', { textContent: words.title }), make('p', { textContent: words.about })]), make('nav', {}, ...(done.length ? [copy, ...starts()] : [...starts(), copy])), says, pre));
  };

  const there = planned();
  if (there.runs.length) { await go(there); return; }
  if (there.done.length) { await finish(there.done); return; }
  await finish([]);
}

async function copied(text: string, shown: HTMLElement): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the older way, and if that is refused as well it is marked at least */ }
  getSelection()?.selectAllChildren(shown);
  try { return document.execCommand('copy'); } catch { return false; }
}

async function deviceOf(): Promise<Device> {
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
  const chip = String((gl && gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) || '?');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  const adapter = await (navigator.gpu as GPU | undefined)?.requestAdapter().catch(() => null), { vendor = '', architecture = '', description = '' } = adapter?.info ?? {};
  return {
    faults: reported(), chip, gpu: adapter ? [vendor, architecture, description].filter(Boolean).join(' ') || '?' : '', soft: isSoft(chip), browser: navigator.userAgent,
    page: `${innerWidth} x ${innerHeight}, x ${devicePixelRatio}`, day: new Date().toISOString().slice(0, 10),
  };
}

async function measure(place: HTMLElement, { renderer, body }: Run, left: (seconds: number) => void, listens: () => void): Promise<Measured> {
  const long = Number(address().get('seconds')) || SECONDS, idle: number[] = [];
  for (let i = 0, last = await picture(); i < IDLE; i++) { const now = await picture(); idle.push(now - last); last = now; }
  const screen = threeOf(idle)[0], { quality } = options;
  Object.assign(settings, { blood: options.blood, shake: options.shake, quality });
  await take('fighter', body);
  const view = await createView(place, renderer, null), game = new Game({ parts: [view], read: () => new Map() });
  let lost = false, away = document.hidden;
  view.turned = (state) => { lost ||= state !== 'fine'; };
  document.addEventListener('visibilitychange', () => { away = true; });
  const begin = (): void => game.start({ goal: { kind: 'first', rounds: 999 }, arenas: ['sands'], seed: 3 }, withBots([], 8), 'middle');
  begin();
  // Its shaders need a fight that is shown, and then the fight begins anew: the same one, however long that took
  let last = performance.now(), told = -1, counts = false, since = 0;
  const between: number[] = [], processor: number[] = [];
  await new Promise<void>((done, fails) => {
    // If its shaders never get done the next one has its turn
    setTimeout(() => { if (!counts) { view.loop(null); fails(new Error(`Not ready after ${GIVES_UP} s`)); } }, GIVES_UP * 1000);
    void view.ready.then(() => { begin(); counts = true; since = performance.now(); });
    view.loop((now) => {
      const passed = now - last, from = performance.now(), gone = (from - since) / 1000 - SETTLES;
      last = now;
      game.picture(Math.max(0, passed) / 1000);
      if (!counts || gone < 0) return;
      processor.push(performance.now() - from);
      between.push(passed);
      listens();
      const rest = Math.ceil(long - gone);
      if (rest !== told) left(Math.max(0, told = rest));
      if (gone >= long) { view.loop(null); done(); }
    });
  });
  const canvas = place.querySelector('canvas');
  return {
    way: view.way, which: view.which, picture: threeOf(between), processor: threeOf(processor), pictures: between.length, seconds: long,
    late: between.filter((n) => n > screen * 1.5).length, screen, chosen: quality, quality: view.now.quality, field: `${canvas?.width} x ${canvas?.height}`, away, lost,
  };
}
