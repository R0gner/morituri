/**
 * Synthesized colosseum crowd: a continuous stereo murmur of many voices built purely
 * from noise through moving vocal formant filters (no recordings).
 * Follows fight excitement, hushes when two gladiators remain, roars at kills,
 * gasps at near misses, and cheers for the winner. Only voices: single hands that clap would be heard as clinking.
 */
import type { Frame, World } from '../sim';
import type { CrowdCue } from './events';
import type { Slot } from './files';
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
  private angry = false;
  private cheerUntil = 0;
  private matchCheer = false;
  private lastGasp = -10;
  private lastRoar = -10;
  private angryCd = 0;
  private seed = 101;
  private disposed = false;

  /** has: there are finished sounds for that (audience.ts), so nothing is drawn there */
  constructor(private readonly ctx: AudioContext, out: AudioNode, private readonly has: (slot: Slot) => boolean = () => false) {
    this.masterLowpass = ctx.createBiquadFilter();
    this.masterLowpass.type = 'lowpass';
    this.masterLowpass.frequency.value = 1500;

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
      [1040, 2.2, 0.08, -0.45, 0.43],
      [1130, 2.2, 0.08, 0.45, 0.53],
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
    this.angry = false;
    this.cheerUntil = 0;
    this.matchCheer = false;
    this.angryCd = 0;
  }

  /** React to a combat or match cue. */
  react(cue: CrowdCue): void {
    const now = this.ctx.currentTime;
    switch (cue) {
      case 'excitement':
        this.excitement = Math.min(1, this.excitement + 0.16);
        return;
      case 'twoLeft':
        if (!this.angry) {
          this.hush = true;
          this.excitement = 0.15;
        }
        return;
      case 'angry':
        this.hush = false;
        this.angry = true;
        this.excitement = Math.max(this.excitement, 0.72);
        this.angryCd = 2.6;
        this.burstAngry(1.0);
        return;
      case 'roar':
        this.excitement = Math.min(1, this.excitement + 0.45);
        if (now - this.lastRoar > 0.25) {
          this.lastRoar = now;
          this.burstRoar(0.85);
        }
        return;
      case 'gasp':
        if (now - this.lastGasp > 0.3) {
          this.lastGasp = now;
          this.burstGasp();
        }
        return;
      case 'winSwell':
        this.hush = false;
        this.angry = false;
        this.excitement = Math.max(this.excitement, 0.75);
        this.cheerUntil = Math.max(this.cheerUntil, now + 1.4);
        this.burstWinSwell(false);
        return;
      case 'matchWin':
        this.hush = false;
        this.angry = false;
        this.excitement = 0.92;
        this.matchCheer = true;
        this.cheerUntil = now + 2.4;
        this.burstWinSwell(true);
        return;
      case 'cheer':
        this.hush = false;
        this.angry = false;
        this.excitement = 0.82;
        this.cheerUntil = now + 2.0;
        this.burstCheer();
        return;
      case 'groan':
        this.hush = false;
        this.angry = false;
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
    const edgeClosing = frame.world.phase === 'fight' && frame.world.edge > 0;

    if (edgeClosing) {
      this.angry = true;
      this.hush = false;
      this.angryCd -= dt;
      if (this.angryCd <= 0) {
        this.angryCd = 2.8 + Math.random() * 1.4;
        this.burstAngry(0.68);
      }
    }
    if (!edgeClosing && frame.world.phase === 'fight') {
      this.angry = false;
      if (alive === 2) this.hush = true;
      if (alive > 2) this.hush = false;
    }

    this.excitement = Math.max(0.18, this.excitement - dt * 0.11);
    const cheering = now < this.cheerUntil;
    const matchEnd = !!frame.end?.match;
    // Keep victory crowd clearly audible yet below victory music
    const targetLevel = cheering
      ? (this.matchCheer ? 0.175 : 0.15)
      : matchEnd
        ? 0.088
        : this.angry
          ? 0.155
          : this.hush
            ? 0.035
            : 0.055 + 0.06 * this.excitement;

    const versionShift = soundVariants.crowd === 'b' ? 1.2 : 0.96;
    const angryShift = this.angry ? 0.92 : 1;
    const toneScale = versionShift * angryShift * (0.7 + 0.3 * slowPitch);
    const brightHz = cheering
      ? 1900
      : matchEnd
        ? 1300
        : this.angry
          ? 1700
          : this.hush
            ? 800
            : 1000 + 700 * this.excitement;

    this.bedGain.gain.setTargetAtTime(this.has('crowdBed') ? 0.0001 : targetLevel, now, this.hush ? 0.35 : 0.18);
    this.masterLowpass.frequency.setTargetAtTime(Math.max(600, brightHz * (0.65 + 0.35 * slowPitch)), now, 0.2);

    for (const band of this.bands) {
      band.filter.frequency.setTargetAtTime(band.baseHz * toneScale, now, 0.2);
      band.filter.Q.setTargetAtTime(soundVariants.crowd === 'b' ? 3.5 : this.angry ? 2.7 : 2.3, now, 0.2);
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
    if (this.has('killCheer')) return;
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.18 : 0.96;
    const vol = 0.26 * strength;
    for (const [hz, q, w] of [
      [340, 2.1, 0.9],
      [740, 2.2, 1.0],
      [1300, 1.4, 0.45],
    ] as const) {
      s.burst(1.45, vol * w, 'bandpass', hz * shift, hz * shift * 0.86, q, 0, 0.09);
    }
    s.vocal(142, 114, 1.05, vol * 0.42, [640 * shift, 1280 * shift], 0.04);
  }

  private burstGasp(): void {
    if (this.has('crowdBed')) return;
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.18 : 0.96;
    const vol = 0.22;
    s.burst(0.36, vol, 'bandpass', 420 * shift, 720 * shift, 1.8, 0, 0.06);
    s.burst(0.34, vol * 0.6, 'bandpass', 760 * shift, 1150 * shift, 1.4, 0.01, 0.06);
  }

  private burstCheer(): void {
    if (this.has('winCheer')) return;
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.18 : 0.96;
    const vol = 0.17;
    for (const [hz, q, w] of [
      [360, 2.0, 0.85],
      [780, 2.1, 1.0],
      [1300, 1.4, 0.45],
    ] as const) {
      s.burst(1.8, vol * w, 'bandpass', hz * shift, hz * shift * 1.04, q, 0, 0.16);
    }
  }

  private burstWinSwell(match: boolean): void {
    if (this.has('winCheer')) return;
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.18 : 0.96;
    const vol = match ? 0.19 : 0.145;
    const len = match ? 1.85 : 1.15;
    for (const [hz, q, w] of [
      [340, 2.0, 0.85],
      [740, 2.1, 1.0],
      [1300, 1.4, match ? 0.45 : 0.35],
    ] as const) {
      s.burst(len, vol * w, 'bandpass', hz * shift, hz * shift * 1.05, q, 0, match ? 0.18 : 0.12);
    }
  }

  private burstAngry(strength: number): void {
    if (this.has('crowdBed')) return;
    const s = this.cueSynth();
    const shift = soundVariants.crowd === 'b' ? 1.14 : 0.94;
    const vol = 0.18 * strength;
    for (const [hz, q, w] of [
      [310, 2.4, 0.95],
      [660, 2.5, 1.0],
      [1180, 1.6, 0.45],
    ] as const) {
      s.burst(1.25, vol * w, 'bandpass', hz * shift, hz * shift * 0.88, q, 0, 0.14);
    }
    s.vocal(126, 102, 0.9, vol * 0.35, [520 * shift, 1020 * shift], 0.06);
  }
}
