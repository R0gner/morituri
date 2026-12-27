/**
 * Continuous spatial voices for weapons flying through the air.
 * Turning weapons hum in the rhythm of their spin; point-first spears whistle cleanly.
 * Both grow louder and brighter as they approach a living target, pan left/right by arena x,
 * and drop in pitch/rhythm during slow motion.
 */
import { wrapDelta, type Frame, type Thing, type World } from '../sim';
import { WEAPON_AUDIO } from './materials';
import { panOf } from './events';
import { soundVariants } from './settings';
import { noiseBufferOf } from './synth';

const MAX_FLIGHT_VOICES = 6;
const PROXIMITY_NEAR = 0.8;
const PROXIMITY_FAR = 11.5;

interface FlightVoice {
  id: number;
  noise: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  tone: OscillatorNode;
  toneGain: GainNode;
  gain: GainNode;
  pan: StereoPannerNode;
  stopping: boolean;
}

/** Distance from a flying thing to the nearest living fighter it can threaten. */
export function nearestTargetDistance(world: World, thing: Thing): number {
  let best = PROXIMITY_FAR;
  for (const f of world.fighters) {
    if (f.state === 'dead') continue;
    if (f.id === thing.owner && thing.crossed === 0) continue;
    if (thing.passed.includes(f.id)) continue;
    const [dx, dy] = wrapDelta(world, f.x - thing.x, f.y - thing.y);
    const d = Math.hypot(dx, dy);
    if (d < best) best = d;
  }
  return best;
}

/** Normalized proximity loudness 0.2..1.0 (louder the closer it gets to a fighter). */
export function proximityGain(distance: number): number {
  const clamped = Math.max(PROXIMITY_NEAR, Math.min(PROXIMITY_FAR, distance));
  const t = 1 - (clamped - PROXIMITY_NEAR) / (PROXIMITY_FAR - PROXIMITY_NEAR);
  return 0.2 + 0.8 * t * t;
}

export class FlightAudio {
  private readonly voices = new Map<number, FlightVoice>();

  constructor(private readonly ctx: AudioContext, private readonly out: AudioNode) {}

  get activeCount(): number {
    return this.voices.size;
  }

  /** Sync active flight voices with currently flying things in the world. */
  update(frame: Frame, slowPitch: number, budget: number): void {
    const { world } = frame;
    const flying = world.things
      .filter((t) => t.mode === 'air' && t.falls === 0)
      .map((thing) => ({ thing, dist: nearestTargetDistance(world, thing) }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, Math.max(0, Math.min(MAX_FLIGHT_VOICES, budget)));

    const keep = new Set(flying.map((item) => item.thing.id));
    for (const [id, voice] of this.voices) {
      if (!keep.has(id)) this.stopVoice(id, voice);
    }

    const now = this.ctx.currentTime;
    const version = soundVariants.flightHum;
    for (const { thing, dist } of flying) {
      const voice = this.voices.get(thing.id) ?? this.startVoice(thing);
      const w = WEAPON_AUDIO[thing.kind];
      const speed = Math.hypot(thing.vx, thing.vy);
      const speedRatio = Math.max(0.6, Math.min(1.65, speed / 13));
      const prox = proximityGain(dist);

      // Turning weapons pulse in exact rhythm with their angle (two blade passes per revolution)
      const pulse = w.flightPulse && Math.abs(thing.spin) > 0.1
        ? (version === 'a'
          ? 0.22 + 0.78 * Math.abs(Math.sin(thing.angle)) ** 1.4
          : 0.55 + 0.45 * Math.abs(Math.sin(thing.angle)))
        : 1.0;

      const baseHz = w.flightFreq * speedRatio * slowPitch;
      const filterHz = Math.max(80, Math.min(10_000, baseHz * (0.75 + 0.55 * prox) * (0.8 + 0.35 * pulse)));
      const toneHz = Math.max(55, Math.min(3600, baseHz * (version === 'b' ? 0.52 : 0.36)));
      const level = (version === 'b' ? 0.14 : 0.17) * prox * pulse;

      voice.filter.frequency.setTargetAtTime(filterHz, now, 0.025);
      voice.filter.Q.setTargetAtTime(w.flightPulse ? (version === 'b' ? 3.2 : 2.1) : 4.0, now, 0.03);
      voice.tone.frequency.setTargetAtTime(toneHz, now, 0.025);
      voice.toneGain.gain.setTargetAtTime(version === 'b' ? level * 0.65 : level * 0.22, now, 0.025);
      voice.gain.gain.setTargetAtTime(level, now, 0.025);
      voice.pan.pan.setTargetAtTime(panOf(thing.x, world.arena.width), now, 0.02);
    }
  }

  /** Fade out and clear all flight voices (on round start or teardown). */
  clear(): void {
    for (const [id, voice] of this.voices) this.stopVoice(id, voice);
  }

  private startVoice(thing: Thing): FlightVoice {
    const now = this.ctx.currentTime;
    const w = WEAPON_AUDIO[thing.kind];

    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBufferOf(this.ctx);
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = w.flightFreq;
    filter.Q.value = w.flightPulse ? 2.2 : 3.8;

    const tone = this.ctx.createOscillator();
    tone.type = 'triangle';
    tone.frequency.value = w.flightFreq * 0.4;

    const toneGain = this.ctx.createGain();
    toneGain.gain.value = 0.0001;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);

    const pan = this.ctx.createStereoPanner();
    pan.pan.value = 0;

    noise.connect(filter).connect(gain);
    tone.connect(toneGain).connect(pan);
    gain.connect(pan).connect(this.out);

    noise.start(now, Math.random() * 2.5);
    tone.start(now);

    const voice: FlightVoice = { id: thing.id, noise, filter, tone, toneGain, gain, pan, stopping: false };
    this.voices.set(thing.id, voice);
    return voice;
  }

  private stopVoice(id: number, voice: FlightVoice): void {
    this.voices.delete(id);
    if (voice.stopping) return;
    voice.stopping = true;
    const now = this.ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0.0001, now, 0.014);
    voice.toneGain.gain.cancelScheduledValues(now);
    voice.toneGain.gain.setTargetAtTime(0.0001, now, 0.014);
    const stopAt = now + 0.08;
    try {
      voice.noise.stop(stopAt);
      voice.tone.stop(stopAt);
    } catch {
      // Already stopped
    }
  }
}
