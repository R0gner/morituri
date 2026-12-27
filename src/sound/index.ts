/**
 * Public entry point of the Morituri sound engine.
 * Implements `Part` (`begin`, `show`), starts automatically on the first key, touch, click,
 * or gamepad button, and degrades silently whenever Web Audio is unavailable or blocked.
 */
import type { Frame, Part, Person, World } from '../sim';
import { CrowdAudio } from './crowd';
import { mapEvent } from './events';
import { FlightAudio } from './flight';
import { MAX_VOICES, Mixer, slowRate } from './mixer';

export { soundSettings, soundVariants, DUAL_SOUND_IDS, type DualSoundId, type SoundVariant } from './settings';
export { MAX_VOICES, slowRate } from './mixer';

export interface SoundPart extends Part {
  /** Unlock or resume the audio context (called automatically on first user input). */
  unlock(): void;
  /** Number of active voices (one-shots + flying weapons). */
  activeVoices(): number;
  /** Current AudioContext state, or 'unavailable' when sound has not started / is unsupported. */
  state(): AudioContextState | 'unavailable';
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
  let lastWorld: World | null = null;
  let disposed = false;

  const ensureEngine = (): boolean => {
    if (disposed) return false;
    if (ctx) return true;
    const Ctor = typeof globalThis !== 'undefined'
      ? (globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
      : undefined;
    if (!Ctor) return false;
    try {
      ctx = new Ctor();
      mixer = new Mixer(ctx);
      flight = new FlightAudio(ctx, mixer.sfxBus);
      crowd = new CrowdAudio(ctx, mixer.crowdBus);
      if (lastWorld) crowd.begin(lastWorld);
      return true;
    } catch {
      ctx = mixer = flight = crowd = null;
      return false;
    }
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
    unlock,

    state(): AudioContextState | 'unavailable' {
      return ctx ? ctx.state : 'unavailable';
    },

    activeVoices(): number {
      return (mixer?.activeCount ?? 0) + (flight?.activeCount ?? 0);
    },

    begin(world: World, _people: readonly Person[]): void {
      lastWorld = world;
      if (!mixer || !flight || !crowd || !ctx || ctx.state !== 'running') return;
      flight.clear();
      mixer.setSlow(1);
      crowd.begin(world);
      // Rising platforms & arena gate chains at the start of the round
      mixer.play({
        recipe: 'box',
        cacheKey: 'box:heavy',
        params: { material: 'wood', secondary: 'iron', weight: 0.9, force: 0.9, flag: true },
        pan: 0,
        gain: 0.65,
      }, 0);
    },

    show(frame: Frame): void {
      lastWorld = frame.world;
      if (anyGamepadPressed()) unlock();
      if (!ctx || !mixer || !flight || !crowd || ctx.state !== 'running') return;

      mixer.syncSettings();
      const pitch = slowRate(frame.slow);
      mixer.setSlow(frame.slow);

      // Update continuous flight voices first so one-shots know the exact remaining budget of 24
      const flightBudget = Math.min(6, Math.max(0, MAX_VOICES - 8));
      flight.update(frame, pitch, flightBudget);
      const reserved = flight.activeCount;

      // Skip huge fast-forwarded test step batches (frame.seconds > 0.25) to avoid saturating the audio thread
      const events = frame.seconds > 0.25 ? frame.events.slice(-6) : frame.events;
      for (const event of events) {
        const outcome = mapEvent(event, frame.world);
        if (outcome.crowd) crowd.react(outcome.crowd);
        for (const trig of outcome.triggers) {
          mixer.play(
            {
              recipe: trig.recipe,
              cacheKey: trig.cacheKey,
              params: trig.params,
              pan: trig.pan,
              gain: trig.gain,
            },
            reserved,
          );
        }
      }

      crowd.update(frame, pitch);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      detachUnlock();
      flight?.clear();
      crowd?.dispose();
      mixer?.stopAll();
      if (ctx) {
        void ctx.close().catch(() => {});
      }
      ctx = mixer = flight = crowd = null;
    },
  };
}
