/** The beginning: the lobby first, everything else is loaded after that. */
import { address } from './address';
import type { FlowOptions } from './flow';
import { setLanguage } from './i18n';
import { findLobby, type Lobby } from './lobby';
import type { Input, Part } from './sim';

const TESTS = import.meta.env.DEV || import.meta.env.MODE === 'test';
const stage = document.getElementById('stage')!, signs = document.getElementById('signs')!;

async function begin(): Promise<void> {
  const lobby = await findLobby(), wanted = address();
  setLanguage(lobby?.start.shared ?? wanted.get('language') ?? navigator.language);
  if (wanted.has('lab')) { const { openLab } = await import('./lab'); await openLab(stage); return; }
  await play(lobby, wanted);
}

/** `#play=bots`: only bots, at once. `#play=keys`: into the fight with the keyboard, without a menu. */
async function play(lobby: Lobby | null, wanted: ReadonlyMap<string, string>): Promise<void> {
  const [{ Flow }, { Devices, KEYBOARD }] = await Promise.all([import('./flow'), import('./input')]);
  const parts: Part[] = [], held = new Map<string, Input>();
  // Tests switch the drawing off: the machines at GitHub have no graphics chip
  const view = wanted.get('draw') === 'off' ? null : await (await import('./view')).createView(stage, wanted.get('renderer'));
  if (view) parts.push(view);
  parts.push((await import('./sound')).createSound());
  const flow = new Flow({
    place: signs, lobby, devices: new Devices(lobby), parts, held, spot: (view as Partial<Pick<FlowOptions, 'spot'>> | null)?.spot ?? null,
    seed: wanted.has('seed') ? Number(wanted.get('seed')) : null, arena: wanted.get('arena') ?? null,
  });
  const { game } = flow;
  game.speed = Number(wanted.get('speed') ?? 1);
  if (wanted.get('play') === 'bots') flow.watch(Math.min(8, Math.max(1, Number(wanted.get('people') ?? 4))));
  if (wanted.get('play') === 'keys') { flow.join(KEYBOARD); flow.fight(true); }

  if (TESTS) {
    Object.assign(window, {
      morituri: {
        game, flow,
        /** Holds this for somebody until it is called with null */
        hold(person: string, input: Input | null) { if (input) held.set(person, input); else held.delete(person); },
      },
    });
  }
  let last = performance.now();
  const picture = (now: number): void => {
    flow.picture((now - last) / 1000);
    last = now;
    requestAnimationFrame(picture);
  };
  requestAnimationFrame(picture);
  lobby?.ready();
}

void begin();
