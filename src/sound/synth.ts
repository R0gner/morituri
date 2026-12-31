/**
 * Pure Web Audio synthesis primitives. Every method schedules nodes into a given BaseAudioContext
 * (live or OfflineAudioContext) with deterministic seeded randomness so each of the four variations
 * is repeatable, measurably distinct, and stays cohesive with its siblings.
 */
import { DARK_MATERIALS, MATERIALS, type Material } from './materials';

/** Small fast deterministic PRNG (Mulberry32) for reproducible sound variations. */
export type Rand = () => number;

export function makeRand(seed: number): Rand {
  let state = (seed | 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash a string key and variation index into a well-spread 32-bit seed. */
export function hashSeed(key: string, variation: number): number {
  let h = 2166136261 ^ (variation * 374761393);
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const NOISE_SECONDS = 3;
const noiseCache = new Map<number, AudioBuffer>();

/** Deterministic white noise buffer cached per sample rate. */
export function noiseBufferOf(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const cached = noiseCache.get(rate);
  if (cached) return cached;
  const length = Math.round(rate * NOISE_SECONDS);
  const buffer = ctx.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);
  const r = makeRand(0x5a17c3d1 ^ rate);
  for (let i = 0; i < length; i++) data[i] = r() * 2 - 1;
  noiseCache.set(rate, buffer);
  return buffer;
}

const shaperCache = new Map<number, Float32Array<ArrayBuffer>>();

/** Smooth tanh saturation curve normalized to unit peak. */
export function saturationCurve(drive: number): Float32Array<ArrayBuffer> {
  const key = Math.round(drive * 100);
  const existing = shaperCache.get(key);
  if (existing) return existing;
  const norm = Math.tanh(drive);
  const curve = Float32Array.from({ length: 1025 }, (_, i) => {
    const x = i / 512 - 1;
    return Math.tanh(x * drive) / norm;
  });
  shaperCache.set(key, curve);
  return curve;
}

let limiterCurveCache: Float32Array<ArrayBuffer> | null = null;

/** Soft knee ceiling curve: transparent below 0.65, smoothly asymptotic to 0.88 (-1.1 dBFS). */
export function softCeilingCurve(): Float32Array<ArrayBuffer> {
  if (limiterCurveCache) return limiterCurveCache;
  const knee = 0.65;
  const ceiling = 0.88;
  const headroom = ceiling - knee;
  limiterCurveCache = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1;
    const ax = Math.abs(x);
    if (ax <= knee) return x;
    const compressed = knee + headroom * Math.tanh((ax - knee) / headroom);
    return x < 0 ? -compressed : compressed;
  });
  return limiterCurveCache;
}

export interface ToneOpts {
  drop?: number;
  attack?: number;
  fm?: readonly [ratio: number, depth: number];
}

export class Synth {
  readonly rand: Rand;
  readonly ctx: BaseAudioContext;
  readonly out: AudioNode;
  readonly start: number;

  constructor(ctx: BaseAudioContext, out: AudioNode, rand: Rand, start = 0) {
    this.ctx = ctx;
    this.out = out;
    this.rand = rand;
    this.start = start;
  }

  /** Value around 1 within +-spread using this synth's deterministic stream. */
  jitter(spread: number): number {
    return 1 + (this.rand() * 2 - 1) * spread;
  }

  private clampFreq(hz: number): number {
    return Math.max(24, Math.min(this.ctx.sampleRate * 0.45, hz));
  }

  private envelope(vol: number, t: number, len: number, attack: number): GainNode {
    const g = this.ctx.createGain();
    const safeVol = Math.max(1e-5, vol);
    const safeLen = Math.max(0.004, len);
    const att = Math.min(attack, safeLen * 0.7);
    if (att > 0.0005) {
      g.gain.setValueAtTime(1e-5, t);
      g.gain.linearRampToValueAtTime(safeVol, t + att);
    } else {
      g.gain.setValueAtTime(safeVol, t);
    }
    g.gain.exponentialRampToValueAtTime(Math.max(1e-5, safeVol * 0.0008), t + safeLen);
    g.connect(this.out);
    return g;
  }

  /** Filtered noise burst with gliding cutoff. */
  burst(
    len: number,
    vol: number,
    type: BiquadFilterType,
    f0: number,
    f1: number,
    q = 1,
    at = 0,
    attack = 0.002,
  ): void {
    const t = this.start + at;
    const src = this.ctx.createBufferSource();
    src.buffer = noiseBufferOf(this.ctx);
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.Q.value = Math.max(0.2, q);
    filter.frequency.setValueAtTime(this.clampFreq(f0), t);
    filter.frequency.exponentialRampToValueAtTime(this.clampFreq(f1), t + Math.max(0.004, len));
    src.connect(filter).connect(this.envelope(vol, t, len, attack));
    src.start(t, this.rand() * (NOISE_SECONDS - 0.1));
    src.stop(t + len + 0.01);
  }

  /** Smooth air-displacement whoosh peaking at peakFrac, with ultrasonic rolloff so low swings stay truly deep. */
  whoosh(len: number, vol: number, f0: number, f1: number, q: number, at = 0, peakFrac = 0.36, rolloffScale = 1.85): void {
    const t = this.start + at;
    const src = this.ctx.createBufferSource();
    src.buffer = noiseBufferOf(this.ctx);
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = Math.max(0.5, q);
    const mid = Math.sqrt(Math.max(40, f0) * Math.max(40, f1));
    const peakT = t + len * Math.max(0.1, Math.min(0.8, peakFrac));
    filter.frequency.setValueAtTime(this.clampFreq(f0), t);
    filter.frequency.exponentialRampToValueAtTime(this.clampFreq(f1), peakT);
    filter.frequency.exponentialRampToValueAtTime(this.clampFreq(mid * 0.72), t + len);

    const rolloff = this.ctx.createBiquadFilter();
    rolloff.type = 'lowpass';
    rolloff.Q.value = 0.7;
    rolloff.frequency.setValueAtTime(this.clampFreq(Math.max(f0, f1) * rolloffScale), t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(1e-5, t);
    g.gain.linearRampToValueAtTime(Math.max(1e-5, vol), peakT);
    g.gain.exponentialRampToValueAtTime(1e-5, t + len);
    src.connect(filter).connect(rolloff).connect(g).connect(this.out);
    src.start(t, this.rand() * (NOISE_SECONDS - 0.1));
    src.stop(t + len + 0.01);
  }

  /** Oscillator gliding from f0 to f1, with optional decaying FM modulation. */
  tone(type: OscillatorType, f0: number, f1: number, len: number, vol: number, at = 0, opts: ToneOpts = {}): void {
    const t = this.start + at;
    const drop = Math.max(0.004, opts.drop ?? len);
    const attack = opts.attack ?? 0.001;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(this.clampFreq(f0), t);
    osc.frequency.exponentialRampToValueAtTime(this.clampFreq(f1), t + drop);
    osc.connect(this.envelope(vol, t, len, attack));
    osc.start(t);
    osc.stop(t + len + 0.01);
    if (!opts.fm) return;
    const mod = this.ctx.createOscillator();
    const depth = this.ctx.createGain();
    mod.frequency.setValueAtTime(this.clampFreq(f0 * opts.fm[0]), t);
    const swing = f0 * opts.fm[1];
    depth.gain.setValueAtTime(Math.max(1, swing), t);
    depth.gain.exponentialRampToValueAtTime(Math.max(0.5, swing * 0.02), t + len);
    mod.connect(depth).connect(osc.frequency);
    mod.start(t);
    mod.stop(t + len + 0.01);
  }

  /** Soft waveshaper saturation stage around inner synthesis calls. */
  driven(drive: number, vol: number, build: (s: Synth) => void): void {
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = saturationCurve(drive);
    shaper.oversample = '2x';
    const g = this.ctx.createGain();
    g.gain.value = vol;
    shaper.connect(g).connect(this.out);
    build(new Synth(this.ctx, shaper, this.rand, this.start));
  }

  /** Low impact body thump with fast downward pitch drop. */
  thump(f0: number, f1: number, len: number, vol: number, at = 0, drop = 0.04): void {
    this.tone('sine', f0, f1, len, vol * 0.65, at, { drop, attack: 0.0015 });
  }

  /** Crisp transient impact click centered around f Hz (band-limited to avoid ultrasonic hiss). */
  crack(f: number, vol: number, at = 0, len = 0.012): void {
    this.burst(len, vol, 'bandpass', f * 1.15, f * 0.78, 1.0, at, 0.0006);
  }

  /** Inharmonic metallic ring whose upper partials decay faster than the fundamental. */
  ringingMetalRing(material: Material, fundamental: number, len: number, vol: number, at = 0, spread = 0.018): void {
    const props = MATERIALS[material];
    if (!props.partials.length || props.sustain <= 0) return;
    const nyquist = this.ctx.sampleRate * 0.42;
    const totalLen = len * props.sustain;
    props.partials.forEach((ratio, index) => {
      const f = fundamental * ratio * this.jitter(spread);
      if (f >= nyquist) return;
      const partialLen = Math.max(0.025, totalLen / (1 + index * props.decaySlope));
      const partialVol = vol / (1 + index * 0.62);
      const glide = f * (1 - 0.004 * (index + 1));
      this.tone('sine', f, glide, partialLen, partialVol, at, { attack: 0.0008 });
    });
  }

  /** Gritty forged metallic ring: FM-roughened partials through gentle saturation and closing lowpass, never a clean bell. */
  forgedMetalRing(material: Material, fundamental: number, len: number, vol: number, at = 0, spread = 0.024): void {
    const props = DARK_MATERIALS[material];
    if (!props.partials.length || props.sustain <= 0) return;
    const t = this.start + at;
    const nyquist = this.ctx.sampleRate * 0.4;
    const totalLen = Math.max(0.05, len * props.sustain);
    const dark = material === 'bronze';

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.65;
    lp.frequency.setValueAtTime(this.clampFreq(dark ? fundamental * 4.8 : fundamental * 7.8), t);
    lp.frequency.exponentialRampToValueAtTime(
      this.clampFreq(dark ? Math.max(460, fundamental * 2.0) : Math.max(1300, fundamental * 2.9)),
      t + totalLen,
    );

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = saturationCurve(dark ? 1.85 : 2.5);
    shaper.oversample = '2x';
    shaper.connect(lp).connect(this.out);
    const inner = new Synth(this.ctx, shaper, this.rand, this.start);

    // Gritty metallic impact scrape in the first 14..28 ms so iron/bronze hits feel forged, not musical
    inner.burst(
      Math.min(0.032, totalLen * 0.25),
      vol * (dark ? 0.52 : 0.92),
      'bandpass',
      fundamental * (dark ? 2.3 : 3.1),
      fundamental * (dark ? 1.05 : 1.65),
      1.35,
      at,
      0.0005,
    );

    props.partials.forEach((ratio, index) => {
      const f = fundamental * ratio * this.jitter(spread);
      if (f >= nyquist) return;
      const partialLen = Math.max(0.024, totalLen / (1 + index * props.decaySlope));
      const partialVol = (vol * (dark ? 0.72 : 0.68)) / (1 + index * (dark ? 0.76 : 0.64));
      const glide = f * (1 - 0.007 * (index + 1));
      const fmRatio = dark ? 1.41 + index * 0.23 : 1.73 + index * 0.31;
      const fmDepth = index < 2 ? (dark ? 0.13 : 0.22) : 0.08;
      inner.tone('sine', f, glide, partialLen, partialVol, at, {
        attack: 0.0006,
        drop: Math.min(0.045, partialLen),
        fm: [fmRatio, fmDepth],
      });
    });
  }

  /** Short, dull wooden impact built from tightly damped bandpass resonances. */
  woodKnock(modes: readonly number[], len: number, vol: number, at = 0): void {
    modes.forEach((mode, index) => {
      const f = mode * this.jitter(0.045);
      const mLen = Math.max(0.02, len / (1 + index * 0.55));
      const mVol = (vol * 1.45) / (1 + index * 0.45);
      this.burst(mLen, mVol, 'bandpass', f, f * 0.9, 8.5, at, 0.001);
    });
  }

  /** Short, dull wooden impact: dry timber smack plus tightly damped low-mid body knock. */
  thuddingWoodKnock(modes: readonly number[], len: number, vol: number, at = 0): void {
    const low = modes[0] ?? 180;
    this.burst(Math.min(0.024, len * 0.3), vol * 0.72, 'lowpass', low * 5.2, low * 1.4, 0.8, at, 0.0007);
    this.thump(low * 0.85, low * 0.42, Math.min(0.075, len * 0.7), vol * 0.52, at, 0.022);
    modes.forEach((mode, index) => {
      const f = mode * this.jitter(0.055);
      const mLen = Math.max(0.018, (len * 0.75) / (1 + index * 0.75));
      const mVol = (vol * 1.15) / (1 + index * 0.58);
      this.burst(mLen, mVol, 'bandpass', f, f * 0.86, 4.6, at, 0.0009);
    });
  }

  /** Dry mineral stone impact: short crack, grit, and low rock mass. */
  stoneHit(fundamental: number, len: number, vol: number, at = 0): void {
    this.crack(fundamental * 2.1, vol * 0.55, at, 0.01);
    this.woodKnock([fundamental * 0.78, fundamental * 1.65], len * 0.55, vol * 0.65, at);
    this.thump(fundamental * 0.24, fundamental * 0.09, len * 0.75, vol * 0.6, at, 0.032);
    this.dust(len * 0.8, vol * 0.3, fundamental * 1.6, at + 0.004);
  }

  /** Dry mineral stone impact: short crack, grit, and low rock mass. */
  heavyStoneHit(fundamental: number, len: number, vol: number, at = 0): void {
    this.crack(fundamental * 1.85, vol * 0.55, at, 0.01);
    this.thuddingWoodKnock([fundamental * 0.7, fundamental * 1.48], len * 0.5, vol * 0.65, at);
    this.thump(fundamental * 0.22, fundamental * 0.085, len * 0.7, vol * 0.6, at, 0.03);
    this.dust(len * 0.75, vol * 0.32, fundamental * 1.35, at + 0.004);
  }

  /** Flesh impact: low body thump + filtered noise smack, optionally with wet squelch sweep. */
  fleshHit(baseHz: number, len: number, vol: number, wet: boolean, at = 0): void {
    this.thump(baseHz * 0.3, baseHz * 0.12, Math.max(0.07, len * 0.65), vol * 0.8, at, 0.038);
    this.burst(Math.min(0.065, len * 0.45), vol * 0.78, 'lowpass', baseHz * 2.3, baseHz * 0.45, 0.9, at, 0.001);
    if (!wet) {
      this.burst(len * 0.55, vol * 0.35, 'bandpass', baseHz * 0.85, baseHz * 0.4, 2.0, at + 0.006, 0.002);
      return;
    }
    this.burst(len * 0.85, vol * 0.65, 'bandpass', baseHz * 0.55, baseHz * 1.55, 3.6, at + 0.01, 0.01);
    this.burst(len * 0.6, vol * 0.4, 'bandpass', baseHz * 1.4, baseHz * 0.42, 4.2, at + len * 0.28, 0.008);
  }

  /** Dull flesh impact: heavy body thud; when wet, staggered low-Q dampened bursts without synth filter sweeps. */
  dullFleshHit(baseHz: number, len: number, vol: number, wet: boolean, at = 0): void {
    this.thump(Math.min(138, baseHz * 0.24), Math.max(36, baseHz * 0.095), Math.max(0.08, len * 0.7), vol * 0.88, at, 0.042);
    this.burst(Math.min(0.065, len * 0.42), vol * 0.82, 'lowpass', Math.min(1100, baseHz * 1.65), Math.min(260, baseHz * 0.38), 0.75, at, 0.002);
    if (!wet) {
      this.burst(len * 0.48, vol * 0.42, 'lowpass', Math.min(620, baseHz * 0.9), 150, 0.8, at + 0.004, 0.003);
      return;
    }
    // Layered organic wet meat/tear bursts at low Q (never high-Q sci-fi wah sweeps)
    const wetTimes = [0.006, 0.024, 0.048, 0.078];
    const wetFreqs = [baseHz * 1.35, baseHz * 0.82, baseHz * 1.12, baseHz * 0.62];
    const wetVols = [0.68, 0.56, 0.44, 0.3];
    for (let i = 0; i < wetTimes.length; i++) {
      const wt = at + wetTimes[i]! * this.jitter(0.14);
      const wf = wetFreqs[i]! * this.jitter(0.12);
      const wl = Math.max(0.028, len * (0.26 + 0.08 * i));
      this.burst(wl, vol * wetVols[i]!, 'bandpass', wf, wf * 0.68, 1.35, wt, 0.004);
    }
    this.burst(len * 0.75, vol * 0.45, 'lowpass', Math.min(900, baseHz * 1.15), 190, 0.7, at + 0.012, 0.01);
  }

  /**
   * Dry sand, dust and rubble: one soft breath of broad noise without any pitch. Never single grains with a pitch each:
   * so few of them are heard one by one, and that is clinking.
   */
  dust(len: number, vol: number, hz: number, at = 0): void {
    this.burst(len, vol, 'lowpass', hz, hz * 0.45, 0.5, at, len * 0.3);
  }

  /** Warm bronze arena horn (Roman cornu). */
  horn(f0: number, f1: number, len: number, vol: number, at = 0, attack = 0.055): void {
    for (const detune of [0.995, 1.006]) {
      this.tone('sine', f0 * detune, f1 * detune, len, vol * 0.45, at, { attack, fm: [1, 1.9] });
    }
    this.tone('triangle', f0 * 0.5, f1 * 0.5, len, vol * 0.35, at, { attack });
  }

  /** Warm bronze arena horn (Roman cornu) routed through a mellow brass lowpass. */
  mellowHorn(f0: number, f1: number, len: number, vol: number, at = 0, attack = 0.065): void {
    const t = this.start + at;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.85;
    lp.frequency.setValueAtTime(this.clampFreq(f0 * 3.4), t);
    lp.frequency.exponentialRampToValueAtTime(this.clampFreq(f1 * 2.1), t + len);
    lp.connect(this.out);
    const h = new Synth(this.ctx, lp, this.rand, this.start);
    for (const detune of [0.994, 1.005]) {
      h.tone('sine', f0 * detune, f1 * detune, len, vol * 0.44, at, { attack, fm: [1, 1.45] });
    }
    h.tone('triangle', f0 * 0.5, f1 * 0.5, len, vol * 0.36, at, { attack });
    // Subtle warm breath air inside the brass tube
    h.burst(len * 0.85, vol * 0.14, 'bandpass', f0 * 2.2, f1 * 1.6, 1.4, at, attack * 1.1);
  }

  /** Short formant-filtered vocal exhale/grunt for fatal blows. */
  vocal(f0: number, f1: number, len: number, vol: number, formants: readonly number[], at = 0): void {
    const t = this.start + at;
    formants.forEach((f, idx) => {
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 4.2;
      bp.frequency.setValueAtTime(this.clampFreq(f * 1.1), t);
      bp.frequency.exponentialRampToValueAtTime(this.clampFreq(f * 0.78), t + len);
      bp.connect(this.out);
      const inner = new Synth(this.ctx, bp, this.rand, this.start);
      const scale = vol / (1 + idx * 0.55);
      inner.tone('sawtooth', f0, f1, len, scale * 0.9, at, { attack: 0.015, fm: [0.41, 0.1] });
      inner.burst(len, scale * 0.35, 'lowpass', 2400, 900, 0.8, at, 0.015);
    });
  }

  /** Breathless dark formant exhale without pitched oscillator buzz. */
  breathVocal(_f0: number, _f1: number, len: number, vol: number, formants: readonly number[], at = 0): void {
    const t = this.start + at;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.7;
    lp.frequency.value = 1150;
    lp.connect(this.out);
    const inner = new Synth(this.ctx, lp, this.rand, this.start);
    formants.forEach((f, idx) => {
      const hz = Math.min(1050, f);
      const scale = (vol * 0.85) / (1 + idx * 0.5);
      inner.burst(len, scale, 'bandpass', hz * 1.06, hz * 0.78, 1.9, at, Math.min(0.06, len * 0.18));
    });
    inner.burst(len, vol * 0.4, 'lowpass', 360, 180, 0.7, at, Math.min(0.05, len * 0.15));
    void t;
  }
}
