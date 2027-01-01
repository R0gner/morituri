/** The beginning: the lobby first, everything else is loaded after that. */
import { address } from './address';
import { setLanguage } from './i18n';
import type { Line } from './line';
import { isCode, readCode } from './net/codes';
import { loadAgain, lostToday, pictureLost, takeKept } from './kept';
import { beginReport } from './report';
import { findLobby, type Lobby } from './lobby';
import type { Input, Part } from './sim';
import type { Way } from './view';

const TESTS = import.meta.env.DEV || import.meta.env.MODE === 'test';
const stage = document.getElementById('stage')!, signs = document.getElementById('signs')!;

async function begin(): Promise<void> {
  // It hung while it drew: from now on in another way, as after a lost chip
  const hung = beginReport();
  if (hung) pictureLost(hung);
  const lobby = await findLobby(), wanted = address();
  const { options } = await import('./ui/options');
  setLanguage(lobby?.start.shared ?? wanted.get('language') ?? (options.language || navigator.language));
  await keepVariants();
  if (wanted.get('lab') === 'speed') { const { openSpeed } = await import('./speed'); await openSpeed(stage, signs); return; }
  if (wanted.get('lab') === 'ring') { const { openRing } = await import('./ring'); await openRing(stage, signs); return; }
  if (wanted.has('lab')) { const { openLab } = await import('./lab'); await openLab(stage); return; }
  await play(lobby, wanted);
}

/** Which of two versions of a sound somebody likes better is chosen in the lab and counts in the fight as well */
async function keepVariants(): Promise<void> {
  const { soundVariants } = await import('./sound'), stored = 'morituri-sounds';
  try {
    for (const [sound, variant] of Object.entries(JSON.parse(localStorage.getItem(stored) ?? '{}') as object)) if (sound in soundVariants && (variant === 'a' || variant === 'b')) Object.assign(soundVariants, { [sound]: variant });
  } catch { /* nothing is kept here */ }
  addEventListener('pagehide', () => { try { localStorage.setItem(stored, JSON.stringify(soundVariants)); } catch { /* then only until now */ } });
}

async function lineOf(lobby: Lobby, direct: boolean): Promise<Line> {
  const { Line, Visit } = await import('./line'), line = new Line(new Visit(lobby), direct);
  lobby.on('group', () => line.hello());
  return line;
}

/** `#play=bots`: only bots, at once. `#play=keys`: into the fight with the keyboard, without a menu. */
async function play(lobby: Lobby | null, wanted: ReadonlyMap<string, string>): Promise<void> {
  const [{ Flow }, { Devices, KEYBOARD }, { loud, options }] = await Promise.all([import('./flow'), import('./input'), import('./ui/options')]);
  const parts: Part[] = [], held = new Map<string, Input>();
  // Tests switch the drawing off: the machines at GitHub have no graphics chip
  const [picture, sound, music] = await Promise.all([wanted.get('draw') === 'off' ? null : import('./view'), import('./sound'), import('./music')]);
  const view = picture && await picture.createView(stage, wanted.get('renderer'), lostToday() as Way | null);
  if (view) parts.push(view);
  // Or nothing is drawn, but it can be measured where it would be
  const measure = TESTS && wanted.has('measure') ? (await import('./view/measure')).createMeasure(stage) : null;
  if (measure) parts.push(measure);
  const sounds = sound.createSound();
  parts.push(sounds, music.createMusic(() => flow.state));
  // Everybody on their own device. At one screen there is no server at all.
  const line = lobby?.start.mode === 'own' ? await lineOf(lobby, options.direct) : null;
  if (picture && line) picture.settings.own = (person) => lobby!.seats.some((s) => s.person === person);
  const flow = new Flow({
    place: signs, lobby, line, devices: new Devices(lobby), parts, held, spot: (view ?? measure)?.spot ?? null, under: (view ?? measure)?.place ?? null,
    seed: wanted.has('seed') ? Number(wanted.get('seed')) : null, arena: wanted.get('arena') ?? null,
    credits: music.credits,
    window: () => { const { width, height } = stage.getBoundingClientRect(); return width && height ? { width, height } : null; },
    owns(check) { if (picture) picture.settings.own = check ?? (() => true); },
    // In the lobby a page that is gone for long looks broken
    lab: lobby ? null : (what) => { location.hash = `#lab=${what}`; location.reload(); },
    anew: loadAgain,
    readied: () => sounds.ready(),
    tune({ blood, shake, quality, music: volume, musicKind, sounds, crowd }, behind) {
      if (picture) Object.assign(picture.settings, { blood, shake, quality });
      // Behind the menu the fight is only heard from far away
      const far = behind ? 0.25 : 1;
      Object.assign(sound.soundSettings, { sounds: loud(sounds) * far, crowd: loud(crowd) * far });
      Object.assign(music.musicSettings, { volume: loud(volume), kind: musicKind });
    },
  });
  const { game } = flow;
  game.speed = Number(wanted.get('speed') ?? 1);
  if (view) view.turned = (state) => { if (state === 'lost' && view.lost) pictureLost(view.lost); flow.drawing(state); };
  const kept = takeKept(), begins = (): void => {
    switch (wanted.get('play')) {
      case 'bots': flow.watch(Math.min(8, Math.max(1, Number(wanted.get('people') ?? 4)))); break;
      case 'keys': flow.join(KEYBOARD); flow.fight(true); break;
      default: flow.toMenu();
    }
  };
  if (kept) flow.resume(kept); else begins();
  if (!lobby) {
    // The link of a room, also when somebody opens another one in this tab
    const invited = (): void => { const code = readCode(address().get('room') ?? ''); if (isCode(code)) flow.enterRoom(code); };
    invited();
    addEventListener('hashchange', invited);
  }
  // On this device nothing could be drawn from the beginning
  if (view && view.state !== 'fine') flow.drawing(view.state);

  if (TESTS) {
    Object.assign(window, {
      morituri: {
        game, flow, line, view, measure,
        /** Holds this for somebody until it is called with null */
        hold(person: string, input: Input | null) { if (input) held.set(person, input); else held.delete(person); },
      },
    });
  }
  let last = performance.now();
  const next = (now: number): void => {
    flow.picture(Math.max(0, now - last) / 1000);
    last = now;
  };
  // One loop only: the renderer has its own, and a second one next to it misses pictures
  const alone = (now: number): void => { next(now); requestAnimationFrame(alone); };
  if (view) view.loop(next); else requestAnimationFrame(alone);
  lobby?.ready();
}

void begin();
