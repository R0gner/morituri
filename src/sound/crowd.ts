/**
 * Synthesized colosseum crowd: a continuous stereo murmur of many voices built purely
 * from noise through moving vocal formant filters (no recordings).
 * Follows fight excitement, hushes when two gladiators remain, roars at kills,
 * gasps at near misses, and cheers for the winner.
 */
import type { Frame, World } from '../sim';
import type { CrowdCue } from './events';
import { soundVariants } from './settings';
import { Synth, makeRand, noiseBufferOf } from './synth';

interface FormantBand {
  filter: BiquadFilterNode;
  gain: GainNode;
  baseHz: number;
  baseGain: number;
}

export class CrowdAudio {
  private readonly bands: FormantBand[] = [];
  private readonly sources: AudioBufferSourceNode[] = [];
  private readonly lfos: OscillatorNode[] = [];
  private readonly bedGain: GainNode;
  private readonly cueOut: GainNode;
  private readonly masterLowpass: BiquadFilterNode;
  private excitement = 0.25;
  private hush = false;
  private cheerUntil = 0;
  private lastGasp = -10;
  private lastRoar = -10;
  private seed = 101;
  private disposed = false;

  constructor(private readonly ctx: AudioContext, out: AudioNode) {
    this.masterLowpass = ctx.createBiquadFilter();
    this.masterLowpass.type = 'lowpass';
    this.masterLowpass.frequency.value = 3400;

    this.bedGain = ctx.createGain();
    this.bedGain.gain.value = 0.0001;

    this.cueOut = ctx.createGain();
    this.cueOut.gain.value = 0.55;

    this.bedGain.connect(this.masterLowpass);
    this.cueOut.connect(this.masterLowpass);
    this.masterLowpass.connect(out);

    // Stereo formant banks: left & right slightly detuned so the crowd surrounds the arena
    const specs: readonly [hz: number, q: number, gain: number, pan: number, lfoHz: number][] = [
      [285, 2.3, 0.34, -0.55, 0.17],
      [315, 2.3, 0.34, 0.55, 0.23],
      [640, 2.6, 0.28, -0.7, 0.29],
      [710, 2.6, 0.28, 0.7, 0.37],
      [1340, 3.0, 0.16, -0.45, 0.43],
      [1460, 3.0, 0.16, 0.45, 0.53],
    ];

    const buf = noiseBufferOf(ctx);
    const now = ctx.currentTime;
    for (const [hz, q, gain, pan, lfoHz] of specs) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = hz;
      filter.Q.value = q;

      const bandGain = ctx.createGain();
      bandGain.gain.value = gain;

      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;

      // Slow organic breathing LFO modulating formant frequency
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = lfoHz;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = hz * 0.08;
      lfo.connect(lfoDepth).connect(filter.frequency);

      src.connect(filter).connect(bandGain).connect(panner).connect(this.bedGain);
      src.start(now, Math.random() * 2.4);
      lfo.start(now);

      this.sources.push(src);
      this.lfos.push(lfo);
      this.bands.push({ filter, gain: bandGain, baseHz: hz, baseGain: gain });
    }
  }

  /** Reset crowd mood for a fresh round. */
  begin(world: World): void {
    const alive = world.fighters.filter((f) => f.state !== 'dead').length;
    this.excitement = 0.32;
    this.hush = alive === 2;
    this.cheerUntil = 0;
  }

  /** React to a combat or match cue. */
  react(cue: CrowdCue): void {
    const now = this.ctx.currentTime;
    switch (cue) {
      case 'excitement':
        this.excitement = Math.min(1, this.excitement + 0.16);
        return;
      case 'twoLeft':
        this.hush = true;
        this.excitement = 0.15;
        return;
      case 'roar':
        this.excitement = Math.min(1, this.excitement + 0.45);
        if (now - this.lastRoar > 0.25) {
          this.lastRoar = now;
          this.burstRoar(1.0);
        }
        return;
      case 'gasp':
        if (now - this.lastGasp > 0.3) {
          this.lastGasp = now;
          this.burstGasp();
        }
        return;
      case 'cheer':
        this.hush = false;
        this.excitement = 1;
        this.cheerUntil = now + 2.5;
        this.burstCheer();
        return;
      case 'groan':
        this.hush = false;
        this.excitement = 0.4;
        this.burstGasp();
        return;
    }
  }

  /** Smoothly steer the ambient crowd bed every animation frame. */
  update(frame: Frame, slowPitch: number): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;
    const dt = Math.max(0, Math.min(0.1, frame.seconds));
    const alive = frame.world.fighters.filter((f) => f.state !== 'dead').length;

    if (frame.world.phase === 'fight' && alive === 2) this.hush = true;
    if (alive > 2) this.hush = false;

    this.excitement = Math.max(0.18, this.excitement - dt * 0.11);
    const cheering = now < this.cheerUntil;
    const targetLevel = cheering
      ? 0.24
      : this.hush
        ? 0.048
        : 0.085 + 0.11 * this.excitement;

    const versionShift = soundVariants.crowd === 'b' ? 1.2 : 0.96;
    const toneScale = versionShift * (0.7 + 0.3 * slowPitch);
    const brightHz = cheering ? 4400 : this.hush ? 1350 : 2100 + 1800 * this.excitement;

    this.bedGain.gain.setTargetAtTime(targetLevel, now, this.hush ? 0.35 : 0.18);
    this.masterLowpass.frequency.setTargetAtTime(Math.max(700, brightHz * (0.65 + 0.35 * slowPitch)), now, 0.2);

    for (const band of this.bands) {
      band.filter.frequency.setTargetAtTime(band.baseHz * toneScale, now, 0.2);
      band.filter.Q.setTargetAtTime(soundVariants.crowd === 'b' ? 3.5 : 2.3, now, 0.2);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const now = this.ctx.currentTime;
    this.bedGain.gain.setTargetAtTime(0.0001, now, 0.02);
    for (const s of this.sources) {
      try { s.stop(now + 0.08); } catch { /* ignore */ }
    }
    for (const o of this.lfos) {
      try { o.stop(now + 0.08); } catch { /* ignore */ }
    }
  }

  private cueSynth(): Synth {
    this.seed = (this.seed + 7919) | 0;
    return new Synth(this.ctx, this.cueOut, makeRand(this.seed), this.ctx.currentTime);
  }

  private burstRoar(strength: number): void {
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.18 : 0.96;
    const vol = 0.26 * strength;
    for (const [hz, q, w] of [
      [340, 2.1, 0.9],
      [740, 2.2, 1.0],
      [1460, 2.5, 0.72],
      [2550, 2.2, 0.45],
    ] as const) {
      s.burst(1.45, vol * w, 'bandpass', hz * shift, hz * shift * 0.86, q, 0, 0.09);
    }
    s.vocal(142, 114, 1.05, vol * 0.42, [640 * shift, 1280 * shift], 0.04);
  }

  private burstGasp(): void {
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.18 : 0.96;
    const vol = 0.22;
    s.burst(0.36, vol, 'bandpass', 720 * shift, 1450 * shift, 3.0, 0, 0.05);
    s.burst(0.32, vol * 0.8, 'bandpass', 1680 * shift, 2780 * shift, 3.2, 0.01, 0.045);
  }

  private burstCheer(): void {
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.18 : 0.96;
    const vol = 0.28;
    for (const [hz, q, w] of [
      [390, 2.0, 0.85],
      [880, 2.1, 1.0],
      [1760, 2.4, 0.82],
      [3050, 2.0, 0.55],
    ] as const) {
      s.burst(2.1, vol * w, 'bandpass', hz * shift, hz * shift * 1.05, q, 0, 0.14);
    }
    s.grains(30, 1.9, vol * 0.45, 1000, 4200, 0.12, 2.0, 0.032);
  }
}
