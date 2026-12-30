/**
 * Continuous procedural fire sound along the closing arena edge (world.edge > 0).
 * Matches the strength curve of src/view/closing.ts (ramping in over 1.2 s from world.edge
 * and fading out over 0.5 s when the round ends), with zero audio files.
 */
import { numbers, type Frame } from '../sim';
import { Synth, makeRand, noiseBufferOf } from './synth';

const COMES = 1.2;
const GOES = 0.5;

/** Smooth 0..1 intensity matching src/view/closing.ts `strengthAt`. */
export function edgeFireStrength(edge: number, phase: Frame['world']['phase'], prev: number, seconds: number): number {
  if (phase === 'over') return Math.max(0, prev - seconds / GOES);
  if (edge <= 0) return 0;
  const since = (edge / numbers.CLOSING.most) * numbers.CLOSING.time;
  const t = Math.min(1, Math.max(0, since / COMES));
  return t * t * (3 - 2 * t);
}

interface FlameBand {
  src: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  lfo: OscillatorNode;
  baseHz: number;
}

export class EdgeFireAudio {
  private readonly masterGain: GainNode;
  private readonly crackleOut: GainNode;
  private readonly bands: FlameBand[] = [];
  private started = false;
  private disposed = false;
  private shown = 0;
  private crackleCd = 0;
  private seed = 409;

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0001;

    this.crackleOut = ctx.createGain();
    this.crackleOut.gain.value = 0.45;

    this.crackleOut.connect(this.masterGain);
    this.masterGain.connect(out);
  }

  /** Reset fire bed for a new round. */
  begin(): void {
    this.shown = 0;
    this.crackleCd = 0;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.05);
  }

  /** Steer fire roar and ember crackles from world.edge and slow-motion pitch. */
  update(frame: Frame, slowPitch: number): void {
    if (this.disposed) return;
    const { world, seconds } = frame;
    this.shown = edgeFireStrength(world.edge, world.phase, this.shown, seconds);
    const now = this.ctx.currentTime;

    if (this.shown <= 0.001) {
      if (this.started) this.masterGain.gain.setTargetAtTime(0.0001, now, 0.06);
      return;
    }

    if (!this.started) this.startBed();

    // Grow slightly fuller as the closing perimeter tightens inward
    const tightness = Math.min(1, world.edge / numbers.CLOSING.most);
    const level = (0.095 + 0.065 * tightness) * this.shown;
    this.masterGain.gain.setTargetAtTime(level, now, 0.08);

    const toneScale = 0.68 + 0.32 * slowPitch;
    for (const band of this.bands) {
      band.filter.frequency.setTargetAtTime(band.baseHz * (0.9 + 0.25 * tightness) * toneScale, now, 0.12);
    }

    // Subtle warm ember crackles while burning
    this.crackleCd -= seconds * Math.max(0.25, slowPitch);
    if (this.crackleCd <= 0 && this.shown > 0.15) {
      this.crackleCd = 0.14 + Math.random() * 0.24;
      this.popCrackle(this.shown * (0.7 + 0.3 * tightness));
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.02);
    for (const b of this.bands) {
      try { b.src.stop(now + 0.08); } catch { /* ignore */ }
      try { b.lfo.stop(now + 0.08); } catch { /* ignore */ }
    }
  }

  private startBed(): void {
    this.started = true;
    const buf = noiseBufferOf(this.ctx);
    const now = this.ctx.currentTime;
    const specs: readonly [hz: number, q: number, gain: number, pan: number, lfoHz: number][] = [
      [195, 1.3, 0.55, 0, 0.41],
      [540, 1.8, 0.34, -0.68, 0.67],
      [620, 1.8, 0.34, 0.68, 0.83],
      [1180, 2.2, 0.16, -0.42, 1.13],
      [1320, 2.2, 0.16, 0.42, 1.31],
    ];
    for (const [hz, q, gain, pan, lfoHz] of specs) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = hz;
      filter.Q.value = q;

      const g = this.ctx.createGain();
      g.gain.value = gain;

      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;

      const lfo = this.ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = lfoHz;
      const depth = this.ctx.createGain();
      depth.gain.value = hz * 0.18;
      lfo.connect(depth).connect(filter.frequency);

      src.connect(filter).connect(g).connect(panner).connect(this.masterGain);
      src.start(now, Math.random() * 2.5);
      lfo.start(now);

      this.bands.push({ src, filter, lfo, baseHz: hz });
    }
  }

  private popCrackle(strength: number): void {
    this.seed = (this.seed + 3571) | 0;
    const s = new Synth(this.ctx, this.crackleOut, makeRand(this.seed), this.ctx.currentTime);
    // Wood that cracks in the fire: broad and dull, nothing that has a pitch
    s.burst(0.02 + s.rand() * 0.02, 0.3 * strength, 'lowpass', 900 + s.rand() * 700, 400, 0.5, 0, 0.002);
  }
}
