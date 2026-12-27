/** The beginning: the lobby first, everything else is loaded after that. */
import { address } from './address';
import { setLanguage, t } from './i18n';
import { findLobby, peopleOf, type Lobby } from './lobby';
import type { Input, Part, Person } from './sim';

const TESTS = import.meta.env.DEV || import.meta.env.MODE === 'test';
const stage = document.getElementById('stage')!, signs = document.getElementById('signs')!;

async function begin(): Promise<void> {
  const lobby = await findLobby(), wanted = address();
  setLanguage(lobby?.start.shared ?? wanted.get('language') ?? navigator.language);
  if (wanted.has('lab')) { const { openLab } = await import('./lab'); await openLab(stage); return; }
  await play(lobby, wanted);
}

/** Until there are menus (issue #8) a match begins at once */
async function play(lobby: Lobby | null, wanted: ReadonlyMap<string, string>): Promise<void> {
  const [{ Game }, { connectedPads, devicesOfLobby, devicesOfPage, KEYBOARD, padId }, { somebody, withBots }, { ARENAS }] = await Promise.all([
    import('./game'), import('./input'), import('./people'), import('./sim')]);
  const parts: Part[] = [];
  // Tests switch the drawing off: the machines at GitHub have no graphics chip
  if (wanted.get('draw') !== 'off') parts.push(await (await import('./view')).createView(stage, wanted.get('renderer')));

  const devices = lobby ? devicesOfLobby(lobby) : devicesOfPage(), held = new Map<string, Input>();
  const game = new Game({ parts, read: () => new Map([...devices.read(), ...held]) });
  const onlyBots = wanted.get('play') === 'bots';
  const people = (): Person[] => {
    if (onlyBots) return withBots([], Math.min(8, Math.max(1, Number(wanted.get('people') ?? 4))));
    if (lobby) return peopleOf(lobby);
    return [KEYBOARD, ...connectedPads().map((p) => padId(p.index))].slice(0, 8).map(somebody);
  };
  const arenas = ARENAS.filter((a) => !wanted.get('arena') || a.id === wanted.get('arena')).map((a) => a.id);
  game.speed = Number(wanted.get('speed') ?? 1);
  game.start({ goal: { kind: 'first', rounds: 5 }, arenas, seed: Number(wanted.get('seed') ?? Date.now()) }, people());

  // Whoever comes or leaves: a new round for all, as long as rounds have no end of their own (issue #2)
  const same = (): boolean => people().map((p) => p.id).join() === game.match!.people.join();
  const update = (): void => { if (!same()) game.change(people(), true); };
  if (lobby) {
    lobby.on('group', update);
    lobby.on('pause', () => { game.paused = lobby.paused; });
    game.paused = lobby.paused;
    signs.append(Object.assign(document.createElement('button'), { className: 'way-back', textContent: t().back, tabIndex: -1, onclick: () => lobby.leave() }));
  } else {
    addEventListener('gamepadconnected', update);
    addEventListener('gamepaddisconnected', update);
  }

  if (TESTS) {
    Object.assign(window, {
      morituri: {
        game,
        /** Holds this for somebody until it is called with null */
        hold(person: string, input: Input | null) { if (input) held.set(person, input); else held.delete(person); },
      },
    });
  }
  let last = performance.now();
  const picture = (now: number): void => {
    game.picture((now - last) / 1000);
    last = now;
    requestAnimationFrame(picture);
  };
  requestAnimationFrame(picture);
  lobby?.ready();
}

void begin();
