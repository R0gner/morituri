/** #lab=ring: fight with the real rules, picture, sound and devices against three who only stand there, flip through the finished sounds meanwhile, and say what one thinks of them. */
import { address } from '../address';
import { t } from '../i18n';
import { Aim } from '../aim';
import { Game } from '../game';
import { Devices, KEYBOARD, TOUCH, type Spare } from '../input';
import { lostToday } from '../kept';
import { emptyInput, numbers, somebodyDown, somethingNear, type Input, type Part } from '../sim';
import { createMusic, musicSettings } from '../music';
import { createSound, recordings, soundSettings } from '../sound';
import { fill, isTouch, loud, onOptions, options, showUseful, touchButtons } from '../ui';
import type { Way } from '../view';
import { eventText } from './told';
import { HeardLog, isPlace } from './heard';
import { findLab } from './listener';
import { List, type More, type Press } from './list';
import { PLACES } from './marks';
import { Notes, noteFingers, takeName, type By } from './notes';
import { findPhone, type Phone } from './phone';
import { openShelf, Post } from './post';
import { ARMS_NAMES, PLAYER, RingStage, type Arms } from './stage';

const TESTS = import.meta.env.DEV || import.meta.env.MODE === 'test';
declare const __VERSION__: string;
const KEYS: Readonly<Record<string, Press>> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'mark', NumpadEnter: 'mark', Tab: 'fold' };
/** The keys of notes.ts: none of them does anything in the fight (WASD, Q, E, F, and J, K, L, U, I) */
const THUMBS: Readonly<Record<string, 'up' | 'down'>> = { KeyT: 'up', KeyG: 'down' }, TALK = 'KeyV', WRITE = 'KeyB';
/** So many of the last events belong to a note */
const EVENTS = 8;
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
  // Before the first round: it asks for the packs
  const lab = await findLab(), log = new HeardLog(), events: { at: string; text: string }[] = [];
  Object.assign(recordings.addresses, lab?.packs);
  parts.push({ name: 'notes', begin() {}, show({ events: now }) {
    for (const e of now) { const text = eventText(e); if (text) events.push({ at: new Date().toISOString(), text }); }
    events.splice(0, events.length - EVENTS);
  } });
  const post = lab && new Post(await openShelf(), (state) => notes.told(state));
  const other = (what: More): void => {
    switch (what) {
      case 'write': notes.write(); return;
      case 'anew': void anew(); return;
      default: void phones();
    }
  };
  const list: List = new List({
    arms: () => ring.arms, take: (a) => ring.take(a), end: () => ring.end(), leave, changed: (place) => sound.preview(place),
    more: lab ? ['write', 'anew', ...(lab.phone ? ['phone'] as const : [])] : [], other, marked: (place) => notes.marked(place),
  });
  const notes: Notes = new Notes({
    list, log, post,
    by: (): By => { if (speaks === TOUCH) return 'fingers'; return speaks === KEYBOARD ? 'keys' : 'pad'; },
    quiet(on) { soundSettings.master = on ? 0 : 1; musicSettings.volume = on ? 0 : loud(options.music); },
    moment: () => ({
      chosen: Object.fromEntries(PLACES.map((place) => [place, takeName(list.marks.now(place))])),
      holds: { left: ring.sure.world?.fighters[0]?.holds[0] ?? 'none', right: ring.sure.world?.fighters[0]?.holds[1] ?? 'none' },
      events: events.slice(), version: typeof __VERSION__ === 'string' ? __VERSION__ : 'unknown', packs: { ...recordings.hashes } as Record<string, string>,
      device: { by: devices.kind(speaks), screen: `${innerWidth}x${innerHeight}`, touch: isTouch(), browser: navigator.userAgent.slice(0, 250) },
    }),
  });
  recordings.heard = (slot, take) => { log.add(slot, take); if (isPlace(slot) && list.marks.heard(slot, take)) list.draw(); };
  if (post) {
    post.arrived = ({ id, note }) => { if (note.kind === 'voice') void notes.reads(id); };
    void post.go();
    addEventListener('online', () => void post.go());
    addEventListener('pagehide', () => notes.settle());
  }
  let phone: Phone | null = null;
  const phones = async (): Promise<void> => {
    const words = t().ring.notes, lost = (): void => { phone = null; list.announce(words.phoneGone); };
    phone ??= await findPhone((what, id) => { if (what === 'here') notes.phoneHere(); else notes.apart(what, id); }, lost);
    if (phone) notes.offer(phone.address); else lost();
  };
  /** What was put there since, without a new page */
  const anew = async (): Promise<void> => {
    const words = t().ring.notes;
    list.announce(words.loading);
    try {
      const now = await findLab();
      if (!now) throw new Error('nobody there');
      Object.assign(recordings.addresses, now.packs);
      const changed = await recordings.renew(), fresh = changed ? list.marks.learn() : 0;
      list.draw();
      list.announce(changed ? fill(words.loaded, { n: fresh }) : words.same);
    } catch { list.announce(words.notLoaded); }
  };
  const held: { input: Input | null } = { input: null }, game = new Game({ parts, read: () => new Map() });
  if (isTouch()) document.body.classList.add('touch');
  const fingers = isTouch() ? touchButtons() : null;
  signs.replaceChildren(...(fingers ? [fingers, noteFingers(notes, !!lab)] : []), ...list.elements, ...notes.elements);

  devices.aims = (pointer) => aim.at(PLAYER, pointer);
  addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      if (notes.open) { notes.drop(); return; }
      if (list.reading) list.press('fold'); else leave();
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (!e.repeat && !list.reading) says(e);
    const what = KEYS[e.code];
    if (!what || (e.repeat && what !== 'left' && what !== 'right')) return;
    e.preventDefault();
    list.press(what);
  });
  /** With what somebody says something, whatever they fight with */
  let speaks: string = isTouch() ? TOUCH : KEYBOARD;
  if (fingers) addEventListener('pointerdown', () => { speaks = TOUCH; }, { capture: true });
  const says = (e: KeyboardEvent): void => {
    const thumb = THUMBS[e.code];
    if (thumb || e.code === TALK || e.code === WRITE) speaks = KEYBOARD;
    if (thumb) notes.rate(thumb);
    if (e.code === TALK) { e.preventDefault(); void notes.talk(); }
    // Neither of them is the first letter in the field
    if (e.code === WRITE) { e.preventDefault(); notes.write(); }
  };
  addEventListener('keyup', (e) => { if (e.code === TALK) notes.done(); });
  // Then nobody hears any more that a key was let go
  addEventListener('blur', () => notes.done());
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
    return list.reading || notes.writing ? emptyInput() : input;
  };

  game.watch(ring);
  // The rest of the variants, only here. Until they are there the list says what there is.
  const packs = (['fight', 'ring'] as const).map((pack) => recordings.load(pack).then((there) => { list.draw(); return there; }));
  void Promise.all(packs).then((there) => { if (there.every(Boolean)) { list.marks.learn(); list.draw(); } });
  const press = (what: Spare): void => {
    if (notes.press(what)) return;
    switch (what) { case 'ask': case 'hold': case 'done': case 'drop': return; default: list.press(what, true); }
  };
  // Shaders are made with a fight that is shown, so that goes on meanwhile
  let last = performance.now();
  const next = (now: number): void => {
    const seconds = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    devices.commands(seconds);
    for (const { device, what } of devices.spared()) { speaks = device; press(what); }
    notes.pass(seconds);
    devices.waits.answer = notes.answers;
    devices.waits.drop = notes.drops;
    devices.pointing(true);
    list.pass(seconds);
    if (game.auto) ring.pass(seconds, read);
    game.picture(seconds);
    const { world } = ring.sure, player = world?.fighters[0];
    if (fingers && world && player) showUseful(fingers, somethingNear(world, player), player.state === 'pin' || somebodyDown(world, player));
  };
  if (TESTS) {
    Object.assign(window, { ring: {
      game, stage: ring, list, notes, view, recordings, sound, settings: soundSettings,
      hold: (input: Input | null) => { held.input = input; },
      /** So many steps by hand, each with its picture. After that the clock does nothing any more. */
      step(count: number, input: Input = emptyInput()) { game.auto = false; for (let i = 0; i < count; i++) { ring.step(1, input); game.picture(numbers.STEP); } },
    } });
  }
  const alone = (now: number): void => { next(now); requestAnimationFrame(alone); };
  if (view) view.loop(next); else requestAnimationFrame(alone);
}
