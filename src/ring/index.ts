/** #lab=ring: fight with the real rules, picture, sound and devices against three who only stand there, and flip through the finished sounds meanwhile. */
import { address } from '../address';
import { Aim } from '../aim';
import { Game } from '../game';
import { Devices, TOUCH } from '../input';
import { lostToday } from '../kept';
import { emptyInput, numbers, somebodyDown, somethingNear, type Input, type Part } from '../sim';
import { createMusic, musicSettings } from '../music';
import { createSound, recordings, soundSettings } from '../sound';
import { isTouch, loud, onOptions, showUseful, touchButtons } from '../ui';
import type { Way } from '../view';
import { List } from './list';
import { ARMS_NAMES, PLAYER, RingStage, type Arms } from './stage';

const TESTS = import.meta.env.DEV || import.meta.env.MODE === 'test';
const KEYS: Readonly<Record<string, 'up' | 'down' | 'left' | 'right' | 'mark' | 'fold'>> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'mark', NumpadEnter: 'mark', Tab: 'fold' };
const isUsed = (i: Input): boolean => i.strike || i.block || i.throw || i.take || i.roll || i.jump || !!(i.moveX || i.moveY);

export async function openRing(stage: HTMLElement, signs: HTMLElement): Promise<void> {
  const wanted = address(), ring = new RingStage(Number(wanted.get('seed') ?? Date.now())), devices = new Devices(null, true), sound = createSound(), leave = (): void => { location.hash = '#lab'; location.reload(); };
  const picture = wanted.get('draw') === 'off' ? null : await import('../view'), view = picture && await picture.createView(stage, wanted.get('renderer'), lostToday() as Way | null);
  const aim = new Aim((x, y, height) => view?.place(x, y, height) ?? null), parts: Part[] = [...(view ? [view] : []), sound, createMusic(() => 'fight'), aim];
  const arms = wanted.get('arms') as Arms | undefined;
  if (arms && ARMS_NAMES.includes(arms)) ring.arms = arms;
  onOptions(({ blood, shake, quality, sounds, crowd, music, musicKind }) => {
    if (picture) Object.assign(picture.settings, { blood, shake, quality });
    Object.assign(soundSettings, { sounds: loud(sounds), crowd: loud(crowd) });
    Object.assign(musicSettings, { volume: loud(music), kind: musicKind });
  });
  const list = new List({ arms: () => ring.arms, take: (a) => ring.take(a), end: () => ring.end(), leave, changed: (place) => sound.preview(place) });
  const held: { input: Input | null } = { input: null }, game = new Game({ parts, read: () => new Map() });
  if (isTouch()) document.body.classList.add('touch');
  const fingers = isTouch() ? touchButtons() : null;
  signs.replaceChildren(...(fingers ? [fingers] : []), ...list.elements);

  devices.aims = (pointer) => aim.at(PLAYER, pointer);
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape') { if (list.reading) list.press('fold'); else leave(); return; }
    const what = KEYS[e.code];
    if (!what || (e.repeat && what !== 'left' && what !== 'right')) return;
    e.preventDefault();
    list.press(what);
  });
  /** Whoever does something plays: there is only one gladiator, and any device may have it */
  let mine: string = TOUCH;
  const read = (): Input => {
    if (held.input) return held.input;
    let input = emptyInput();
    for (const device of devices.all()) {
      const now = devices.read(device);
      if (isUsed(now) && device !== mine) mine = device;
      if (device === mine) input = now;
    }
    return list.reading ? emptyInput() : input;
  };

  game.watch(ring);
  // The rest of the variants, only here. Until they are there the list says what there is.
  for (const pack of ['fight', 'ring'] as const) void recordings.load(pack).then(() => list.draw());
  // Shaders are made with a fight that is shown, so that goes on meanwhile
  let last = performance.now();
  const next = (now: number): void => {
    const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    devices.commands(seconds);
    for (const what of devices.spared()) list.press(what, true);
    devices.pointing(true);
    list.pass(seconds);
    if (game.auto) ring.pass(seconds, read);
    game.picture(seconds);
    const { world } = ring.sure, player = world?.fighters[0];
    if (fingers && world && player) showUseful(fingers, somethingNear(world, player), player.state === 'pin' || somebodyDown(world, player));
  };
  if (TESTS) {
    Object.assign(window, { ring: {
      game, stage: ring, list, view, recordings, sound,
      hold: (input: Input | null) => { held.input = input; },
      /** So many steps by hand, each with its picture. After that the clock does nothing any more. */
      step(count: number, input: Input = emptyInput()) { game.auto = false; for (let i = 0; i < count; i++) { ring.step(1, input); game.picture(numbers.STEP); } },
    } });
  }
  const alone = (now: number): void => { next(now); requestAnimationFrame(alone); };
  if (view) view.loop(next); else requestAnimationFrame(alone);
}
