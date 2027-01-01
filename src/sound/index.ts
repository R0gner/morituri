/**
 * Public entry point of the Morituri sound engine.
 * Implements `Part` (`begin`, `show`), starts automatically on the first key, touch, click,
 * or gamepad button, and degrades silently whenever Web Audio is unavailable or blocked.
 */
import { audioContext } from '../audio';
import type { Frame, Part, Person, World } from '../sim';
import { mood } from '../mood';
import { Audience } from './audience';
import { Blows, type Piece, type Playing } from './blows';
import { CrowdAudio } from './crowd';
import { mapEvent, type CrowdCue, type SoundTrigger } from './events';
import { recordings, type Slot } from './files';
import { EdgeFireAudio } from './fire';
import { FlightAudio } from './flight';
import { HatchSound } from './hatches';
import { MAX_VOICES, Mixer, slowRate } from './mixer';
import { TriumphSound } from './triumph';

export { soundSettings, soundVariants, DUAL_SOUND_IDS, type DualSoundId, type SoundVariant } from './settings';
export { MAX_VOICES, slowRate } from './mixer';
export { ALL, recordings, type PackName, type Slot } from './files';

export interface SoundPart extends Part {
  /** Unlock or resume the audio context (called automatically on first user input). */
  unlock(): void;
  /** Number of active voices (one-shots + flying weapons). */
  activeVoices(): number;
  /** Current AudioContext state, or 'unavailable' when sound has not started / is unsupported. */
  state(): AudioContextState | 'unavailable';
  /** Somebody flips through the finished sounds: what comes only now and then is heard at once */
  preview(slot: Slot): void;
  /** Somebody is ready: a blade taps a shield, once and quietly */
  ready(): void;
  /** Release audio resources and input listeners. */
  dispose(): void;
}

const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'click'] as const;

function anyGamepadPressed(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return false;
  try {
    const pads = navigator.getGamepads();
    for (const pad of pads) {
      if (!pad) continue;
      if (pad.buttons.some((b) => b.pressed)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function createSound(): SoundPart {
  let ctx: AudioContext | null = null;
  let mixer: Mixer | null = null;
  let flight: FlightAudio | null = null;
  let crowd: CrowdAudio | null = null;
  let audience: Audience | null = null;
  let fire: EdgeFireAudio | null = null;
  let lastWorld: World | null = null;
  let edgeIgnited = false;
  let disposed = false;
  const hatches = new HatchSound();
  const triumph = new TriumphSound();
  const blows = new Blows(recordings);

  const ensureEngine = (): boolean => {
    if (disposed) return false;
    if (ctx) return true;
    ctx = audioContext();
    if (!ctx) return false;
    try {
      mixer = new Mixer(ctx);
      flight = new FlightAudio(ctx, mixer.sfxBus);
      crowd = new CrowdAudio(ctx, mixer.crowdBus, (slot) => recordings.has(slot));
      audience = new Audience(ctx, mixer.crowdBus, recordings);
      fire = new EdgeFireAudio(ctx, mixer.sfxBus);
      if (lastWorld) {
        crowd.begin(lastWorld);
        fire.begin();
      }
      return true;
    } catch {
      ctx = mixer = flight = crowd = audience = fire = null;
      return false;
    }
  };

  /** Each does what it has: files the one, drawn sounds the other */
  const reacts = (cue: CrowdCue, world: World): void => {
    crowd?.react(cue);
    audience?.react(cue, world);
  };

  const unlock = (): void => {
    if (!ensureEngine() || !ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };

  const onInput = (): void => {
    unlock();
    if (ctx && ctx.state === 'running') detachUnlock();
  };

  const detachUnlock = (): void => {
    if (typeof window === 'undefined') return;
    for (const ev of UNLOCK_EVENTS) window.removeEventListener(ev, onInput, true);
  };

  if (typeof window !== 'undefined') {
    for (const ev of UNLOCK_EVENTS) window.addEventListener(ev, onInput, { capture: true, passive: true });
  }

  return {
    name: 'sound',
    unlock,

    state(): AudioContextState | 'unavailable' {
      return ctx ? ctx.state : 'unavailable';
    },

    activeVoices(): number {
      return (mixer?.activeCount ?? 0) + (flight?.activeCount ?? 0);
    },

    begin(world: World, _people: readonly Person[]): void {
      lastWorld = world;
      mood.begin();
      edgeIgnited = world.edge > 0;
      hatches.begin(world);
      triumph.begin();
      blows.begin();
      // Nobody waits for them: until they are there everything is drawn
      void recordings.load('fight');
      if (!mixer || !flight || !crowd || !fire || !ctx || ctx.state !== 'running') return;
      flight.clear();
      mixer.setSlow(1);
      crowd.begin(world);
      audience?.begin();
      fire.begin();
      // The platforms rise at the start of the round
      mixer.play({
        recipe: 'box',
        cacheKey: 'box:heavy',
        params: { material: 'wood', secondary: 'iron', weight: 0.9, force: 0.9, flag: true },
        pan: 0,
        gain: 0.4,
      }, 0);
    },

    show(frame: Frame): void {
      lastWorld = frame.world;
      // Keep deterministic phase trackers in sync even before AudioContext unlocks
      const hatchTriggers = hatches.next(frame);
      const triumphOutcome = triumph.next(frame);
      const justIgnited = !edgeIgnited && frame.world.edge > 0 && frame.world.phase === 'fight';
      if (justIgnited) edgeIgnited = true;

      // Skip huge fast-forwarded test step batches (frame.seconds > 0.25) to avoid saturating the audio thread
      const long = frame.seconds > 0.25, events = long ? frame.events.slice(-6) : frame.events, outcomes = events.map((event) => mapEvent(event, frame.world));
      // The audience is seen as well, so it notices everything before anything is heard
      for (const { crowd: cue } of long ? outcomes : [...outcomes, triumphOutcome]) if (cue) mood.react(cue);
      if (justIgnited && !long) mood.react('angry');
      mood.next(frame.world, Math.min(0.25, frame.seconds));

      if (anyGamepadPressed()) unlock();
      if (!ctx || !mixer || !flight || !crowd || !fire || ctx.state !== 'running') return;

      mixer.syncSettings();
      const pitch = slowRate(frame.slow);
      mixer.setSlow(frame.slow);

      // Update continuous flight voices first so one-shots know the exact remaining budget of 24
      const flightBudget = Math.min(6, Math.max(0, MAX_VOICES - 8));
      flight.update(frame, pitch, flightBudget);
      const reserved = flight.activeCount;

      const emit = (trig: SoundTrigger): void => {
        mixer!.play(
          {
            recipe: trig.recipe,
            cacheKey: trig.cacheKey,
            params: trig.params,
            pan: trig.pan,
            gain: trig.gain,
            realTime: trig.realTime,
          },
          reserved,
        );
      };

      const piece = (p: Piece): Playing | null => mixer!.playPiece(p, reserved);
      blows.next(frame, piece);

      for (const [i, event] of events.entries()) {
        const outcome = outcomes[i]!;
        if (outcome.crowd) reacts(outcome.crowd, frame.world);
        if (blows.hears(event, frame.world, piece)) continue;
        for (const trig of outcome.triggers) emit(trig);
      }

      if (!long) {
        for (const trig of hatchTriggers) emit(trig);
        if (triumphOutcome.crowd) reacts(triumphOutcome.crowd, frame.world);
        for (const trig of triumphOutcome.triggers) emit(trig);
        if (justIgnited) {
          reacts('angry', frame.world);
          emit({
            recipe: 'edgeIgnite',
            cacheKey: 'edgeIgnite',
            params: { material: 'stone', weight: 0.85, force: 1.0 },
            pan: 0,
            gain: 1,
          });
        }
      }

      fire.update(frame, pitch);
      crowd.update(frame, pitch);
      audience?.update();
    },

    preview(slot: Slot): void {
      if (slot === 'winCheer' && lastWorld && ctx?.state === 'running') reacts('cheer', lastWorld);
    },

    ready(): void {
      if (!mixer || ctx?.state !== 'running') return;
      mixer.syncSettings();
      // Behind a menu everything else is far away
      mixer.play({ recipe: 'block', cacheKey: 'ready', params: { material: 'iron', secondary: 'bronze', weight: 0.3, force: 0.3 }, pan: 0, gain: 2.2, realTime: true }, 0);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      detachUnlock();
      flight?.clear();
      crowd?.dispose();
      audience?.dispose();
      fire?.dispose();
      mixer?.stopAll();
      if (ctx) {
        void ctx.close().catch(() => {});
      }
      ctx = mixer = flight = crowd = audience = fire = null;
    },
  };
}
