/**
 * Every page and moment of the game as full as it can get, for the check of the surfaces: eight people, the longest names, two digits of
 * points, every sign for every device. Put there by hand, so that nobody has to play until it comes up, and it stands still there.
 */
import type { Frame, Page } from '@playwright/test';
import { started } from './helpers';

/** Twelve letters are the longest that the lobby and the game take, these are among the widest */
export const NAMES = ['Wilhelmina M', 'Maximilian W', 'Hannah Wumme', 'Mohammed Ömw', 'Gwendolyn MM', 'Emma Wommaeq', 'Magdalena WW', 'Commodore Mo'];

/** The menus of everybody */
export const MENUS = ['rules', 'settings', 'credits', 'how to play'] as const;
/** Everything around a fight. The notes are above it and above menus. */
export const FIGHT = ['names above the heads', 'what the buttons do', 'who does not fight', 'the dead', 'a round is over', 'pause', 'somebody is gone', 'without them?', 'the end'] as const;
/** Only without a lobby */
export const ALONE = ['who is ready', 'somebody waits', 'a name with the keys', 'a name with a controller', 'whether to leave', 'online', 'a code with the keys', 'a code with a controller', 'a room', 'invite', 'the room is closed', 'a wrong code too often', 'the home screen'] as const;
type Moment = (typeof MENUS | typeof FIGHT | typeof ALONE)[number];

/** Kinds of devices, as src/input calls them. Each has other signs. */
export type Kind = 'keys' | 'mouse' | 'pad' | 'nintendo' | 'xbox' | 'phone' | 'touch';

interface Inside {
  kind: string; card: unknown; table: object | null; known: Map<string, unknown>; members: unknown;
  ways: Record<string, (id?: string) => void>;
  menu: { command(what: string): void; open: boolean };
  signs: Record<string, unknown> & { chips: { kind: string; left: number }[] };
  news: { say(text: string, person?: object): void; element: HTMLElement; left: number };
  line: object | null;
  deeds: { names: Map<string, string>; own: Map<string, number>; kills: Map<string, number>; longest: object };
  options: { devices: Record<string, unknown> };
  page: { has(device: string): boolean; ready: Set<string>; people(): { id: string; name: string }[]; rename(id: string, name: string): void } | null;
  roster: { personOf(device: string): string | null; people(): { id: string }[]; missing(): unknown[]; without(id: string): void };
}

/** Without a lobby: so many people, each with something else in their hands */
export const sit = (page: Page, people: number, fingers: boolean): Promise<void> => page.evaluate(({ all, names }) => {
  const { flow } = window.morituri, f = flow as unknown as Inside;
  // Controllers that nobody has plugged in
  const { devices } = f.options as unknown as { devices: { kind(device: string): string } }, kind = devices.kind.bind(devices);
  devices.kind = (d) => (d.startsWith('pad-') ? 'nintendo' : kind(d));
  f.page!.has = () => true;
  for (const device of all) if (!f.roster.personOf(device)) flow.join(device);
  f.page!.people().forEach((p, i) => f.page!.rename(p.id, names[i]!));
  (flow as unknown as { changed(): void }).changed();
}, { all: [...(fingers ? ['touch', 'pad-0'] : ['keys', 'pad-0', 'touch']), 'pad-1', 'pad-2', 'pad-3', 'pad-4', 'pad-5', 'pad-6'].slice(0, people), names: NAMES });

/** Into a round, where from now on nothing moves by itself */
export async function begin(at: Page | Frame): Promise<void> {
  await at.evaluate(() => { const { flow } = window.morituri; (flow as unknown as { deaf: number }).deaf = 0; flow.fight(true); });
  await at.waitForFunction(() => window.morituri.flow.state === 'fight' && window.morituri.game.world);
  await at.evaluate(() => {
    const { flow, game } = window.morituri, f = flow as unknown as Record<string, unknown> & Inside, nothing = (): void => {};
    // Past the first moment in which the names stand above the heads. Online the clock of the server goes on, but nobody listens to it.
    if (game.online) game.auto = false; else game.step(40);
    f.signs['show'] = f.signs['begin'] = f['follow'] = f['roundOver'] = f['over'] = f['seeThrough'] = f['tellWaiting'] = f['look'] = nothing;
    (f.signs['heads'] as HTMLElement).hidden = true;
  });
}

/** Shows a moment, until leave(). kind: the device in the hand. */
export const show = (at: Page | Frame, moment: Moment, kind?: Kind): Promise<void> => at.evaluate(({ moment: what, kind: device }) => {
  const { flow, game } = window.morituri, f = flow as unknown as Inside, { signs } = f, call = (on: object, name: string, ...a: unknown[]): unknown => (on as Record<string, (...x: unknown[]) => unknown>)[name]!(...a);
  if (device) f.kind = device;
  const people = (): { id: string; name: string; bot: boolean }[] => game.people as never, wins = (): { person: object; wins: number }[] => people().map((person, i) => ({ person, wins: 15 - i }));
  const missing = (): void => { f.roster.missing = () => people().filter((p) => !p.bot).slice(0, 2); };
  const ROOM = { code: 'WMWM', leave() {} };
  const line = (state: string): void => { f.table = ROOM; f.line = { state, close() {}, client: { members: f.members } }; };
  // Whoever plays with fingers is the only one there who is told something
  const LINES = ['block:shield', 'strike:strike', 'move:walk', 'throw:throws', 'look strike:stones', 'jump:jump', 'take:pick', 'roll:roll', 'jump:off', 'block:block'];
  const todo: Record<Moment, () => void> = {
    rules: () => f.ways['rules']!(),
    settings: () => f.ways['settings']!(),
    credits: () => { f.ways['settings']!(); document.querySelector<HTMLElement>('[data-go=credits]')!.click(); },
    'how to play': () => f.ways['how']!(),
    'names above the heads': () => {
      const world = game.world!, spot = (signs['options'] as { spot(x: number, y: number, h: number): { x: number; y: number } | null }).spot, heads = signs['heads'] as HTMLElement;
      heads.hidden = false;
      world.fighters.forEach((g, i) => { if (spot(g.x, g.y, 0)) call(signs, 'place', (signs.chips[i] as unknown as { head: HTMLElement }).head, g.x, g.y, false); });
      call(signs, 'say', document.documentElement.lang === 'de' ? 'Noch zwei' : 'Two are left', 1e9);
    },
    'what the buttons do': () => signs.chips.slice(0, device === 'touch' ? 1 : 8).forEach((c, i) => { c.kind = device!; call(signs, 'sign', c, LINES[i]); }),
    'who does not fight': () => call(signs, 'wait', people().map((person, i) => ({ person, text: document.documentElement.lang === 'de' ? ['Nächste Runde', 'Weg'][i % 2] : ['Next round', 'Away'][i % 2] }))),
    'the dead': () => signs.chips.forEach((c) => (c as unknown as { element: HTMLElement }).element.classList.add('dead')),
    'a round is over': () => call(signs, 'tally', people()[1]!, wins()),
    pause: () => call(flow, 'pause'),
    'somebody is gone': () => { missing(); call(flow, 'pause'); },
    'without them?': () => { missing(); call(flow, 'pause'); f.ways['without']!(); },
    'the end': () => {
      // Both were forgotten when the match began anew
      for (const p of people()) { f.known.set(p.id, p); f.deeds.names.set(p.id, p.name); }
      const [a, b, c] = people() as unknown as [{ id: string }, { id: string }, { id: string }];
      f.deeds.own.set(a.id, 12);
      f.deeds.kills.set(b.id, 38);
      f.deeds.longest = { person: c.id, metres: 24 };
      call(flow, 'finish', { ...game.match!, winner: b.id, wins: Object.fromEntries(wins().map((w, i) => [people()[i]!.id, w.wins])), people: people().map((p) => p.id) }, true);
      (flow as unknown as { deaf: number }).deaf = 0;
    },
    // The longest that stands on the button that begins: two names, and that whoever leads may go ahead
    'who is ready': () => { for (const p of f.page!.people()) if (p.id !== 'p2' && p.id !== 'p3') f.page!.ready.add(p.id); call(flow, 'refresh'); },
    'somebody waits': () => { for (const p of f.page!.people()) if (p.id !== 'p1' && p.id !== 'p3') f.page!.ready.add(p.id); f.kind = 'nintendo'; call(flow, 'refresh'); },
    'a name with the keys': () => f.ways['person']!('p1'),
    'a name with a controller': () => f.ways['person']!('p2'),
    'whether to leave': () => call(flow, 'askLeave', 'p2'),
    online: () => f.ways['online']!(),
    'a code with the keys': () => { f.kind = 'keys'; call(flow, 'askCode'); },
    'a code with a controller': () => { f.kind = 'nintendo'; call(flow, 'askCode'); },
    'a room': () => { f.table = ROOM; call(flow, 'refresh'); },
    invite: () => { f.table = ROOM; f.ways['invite']!(); },
    'the room is closed': () => { line('closed'); call(flow, 'lookElsewhere'); },
    'a wrong code too often': () => { line('tries'); call(flow, 'lookRoom'); },
    'the home screen': () => f.ways['home']!(),
  };
  todo[what]();
}, { moment, kind });

/** Back to where show() began */
export const leave = (at: Page | Frame): Promise<void> => at.evaluate(() => {
  const { flow, game } = window.morituri, f = flow as unknown as Inside, { signs } = f, call = (on: object, name: string, ...a: unknown[]): unknown => (on as Record<string, (...x: unknown[]) => unknown>)[name]!(...a);
  f.table = null;
  f.page?.ready.clear();
  if (!game.online) { f.line = null; call(flow, 'lookElsewhere'); }
  f.roster.missing = () => [];
  if (flow.state === 'menu') { call(flow, 'open', call(flow, 'startScreen')); return; }
  call(flow, 'enter');
  (signs['heads'] as HTMLElement).hidden = true;
  call(signs, 'say', '', 0);
  call(signs, 'wait', []);
  (signs['score'] as HTMLElement).hidden = true;
  (signs['bar'] as HTMLElement).classList.remove('away', 'faint');
  signs.chips.forEach((c) => { call(signs, 'sign', c, ''); (c as unknown as { element: HTMLElement }).element.classList.remove('dead'); });
  if (!game.online) game.auto = false;
});

/** Whatever may be said above everything: '' for nothing */
export const note = (at: Page | Frame, text: string): Promise<void> => at.evaluate((said) => { (window.morituri.flow as unknown as { signs: { tell(t: string): void } }).signs.tell(said); }, text);
/** One line for a moment: somebody has come */
export const news = (at: Page | Frame, on: boolean): Promise<void> => at.evaluate((there) => {
  const { news: line, roster } = window.morituri.flow as unknown as Inside;
  if (there) line.say(document.documentElement.lang === 'de' ? 'Wilhelmina MW spielt mit' : 'Wilhelmina MW has left', roster.people()[0]);
  line.left = there ? 1e9 : 0;
  line.element.hidden = !there;
}, on);

/** As bright as the sand gets in the sun: letters have to stand out from it, and without a picture there is only the dark page behind them */
export const sand = async (at: Page | Frame): Promise<void> => { await started(at); await at.addStyleTag({ content: '#stage { background: #d9b483; }' }); };
/** The counter of pictures, which people can switch on: it always says the same here */
export const counter = (at: Page | Frame): Promise<void> => at.evaluate(() => { const { fps } = window.morituri.flow as unknown as { fps: { on: boolean; tick(): void; element: HTMLElement } }; fps.on = true; fps.tick = () => {}; fps.element.textContent = '144 FPS'; Object.defineProperty(fps, 'on', { set() {} }); });
