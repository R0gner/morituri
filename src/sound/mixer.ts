/**
 * Voice pool, stereo panning, 4-variation offline cache, soft limiter, and slow-motion pitch/speed control.
 * Enforces a hard cap of 24 concurrent voices where the highest-priority sounds always win.
 */
import { speakers } from '../audio';
import { LEVELS, RECIPES, VARIATIONS, renderRecipe, type Level, type RecipeId, type RecipeParams, type RenderedTake } from './recipes';
import { soundSettings, soundVariants, type SoundVariant } from './settings';
import { softCeilingCurve } from './synth';
import type { Piece, Playing } from './blows';

export const MAX_VOICES = 24;
const STEAL_FADE = 0.006;
const LATE_MS = 160;
const MASTER_CEILING = 0.89;
/** Seconds: whatever begins or ends in the middle of a file does it without a click */
const CUT = { in: 0.0015, out: 0.012 };

export interface VoiceSlot {
  priority: number;
  level: Level;
  until: number;
}

/**
 * Pure voice-selection policy: picks a free slot, or steals the lowest-priority (and earliest-ending)
 * active slot when the cap is reached. Returns -1 if the cap is full and every active voice has
 * strictly higher priority than the incoming sound.
 */
export function chooseVoiceSlot(
  slots: readonly VoiceSlot[],
  now: number,
  level: Level,
  priority: number,
  maxSame: number,
  maxTotal: number,
): number {
  let same = 0;
  let oldestSame = -1;
  let free = -1;
  let weakest = -1;

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]!;
    if (s.until <= now) {
      if (free < 0) free = i;
      continue;
    }
    if (s.level === level) {
      same++;
      if (oldestSame < 0 || s.until < slots[oldestSame]!.until) oldestSame = i;
    }
    if (s.priority <= priority) {
      const better =
        weakest < 0 ||
        s.priority < slots[weakest]!.priority ||
        (s.priority === slots[weakest]!.priority && s.until < slots[weakest]!.until);
      if (better) weakest = i;
    }
  }

  if (same >= maxSame) return oldestSame;
  if (free >= 0) return free;
  if (slots.length < maxTotal) return slots.length;
  return weakest;
}

/** Choose a variation index in 0..count-1 that never repeats `last` when count > 1. */
export function pickVariation(last: number, count: number, rand = Math.random): number {
  if (count <= 1) return 0;
  const i = Math.floor(rand() * count) % count;
  return i === last ? (i + 1) % count : i;
}

/** Map simulation slow factor (0.12..1) to audible playbackRate (0.31..1.0). */
export function slowRate(slow: number): number {
  const clamped = Math.max(0.05, Math.min(1, slow));
  if (clamped >= 0.999) return 1;
  return Math.max(0.28, clamped ** 0.55);
}

interface ActiveStrip extends VoiceSlot {
  gain: GainNode;
  pan: StereoPannerNode;
  source: AudioBufferSourceNode | null;
  baseRate: number;
  realTime: boolean;
}

interface CacheEntry {
  takes: (RenderedTake | undefined)[];
  pending: Map<number, Promise<RenderedTake | null>>;
}

export interface PlayRequest {
  recipe: RecipeId;
  cacheKey: string;
  params: Omit<RecipeParams, 'variation' | 'version'>;
  pan?: number;
  gain?: number;
  rate?: number;
  /** Explicit variation index (0..3) for #lab auditioning. */
  variation?: number;
  /** Explicit A/B version override. */
  version?: SoundVariant;
  /** True when the sound follows real-time movement (winner pose) instead of slow motion. */
  realTime?: boolean;
}

const MAX_PENDING_RENDERS = 4;

export class Mixer {
  readonly sfxBus: GainNode;
  readonly crowdBus: GainNode;
  private readonly masterGain: GainNode;
  private readonly strips: ActiveStrip[] = [];
  private readonly cache = new Map<string, CacheEntry>();
  private readonly lastVar = new Map<string, number>();
  private readonly lastGate = new Map<string, number>();
  private renderChain: Promise<void> = Promise.resolve();
  private queuedRenders = 0;
  private currentSlow = 1;
  private rate: number;

  constructor(readonly ctx: AudioContext) {
    this.rate = Math.min(48_000, ctx.sampleRate);

    this.sfxBus = ctx.createGain();
    this.crowdBus = ctx.createGain();
    this.masterGain = ctx.createGain();

    // Soft limiter chain: soft tanh ceiling -> fast brickwall-style compressor -> -1 dBFS ceiling
    const shaper = ctx.createWaveShaper();
    shaper.curve = softCeilingCurve();
    shaper.oversample = '2x';

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -3;
    comp.knee.value = 6;
    comp.ratio.value = 12;
    comp.attack.value = 0.002;
    comp.release.value = 0.08;

    const ceiling = ctx.createGain();
    ceiling.gain.value = MASTER_CEILING;

    this.sfxBus.connect(this.masterGain);
    this.crowdBus.connect(this.masterGain);
    this.masterGain.connect(shaper).connect(comp).connect(ceiling).connect(speakers(ctx));

    this.syncSettings();
  }

  /** Number of currently playing one-shot voices. */
  get activeCount(): number {
    const now = this.ctx.currentTime;
    let n = 0;
    for (const s of this.strips) if (s.until > now) n++;
    return n;
  }

  /** Apply soundSettings (master, sounds, crowd) smoothly. */
  syncSettings(): void {
    const now = this.ctx.currentTime;
    const clamp = (v: number): number => Math.max(0, Math.min(1.5, Number.isFinite(v) ? v : 1));
    this.masterGain.gain.setTargetAtTime(clamp(soundSettings.master), now, 0.015);
    this.sfxBus.gain.setTargetAtTime(clamp(soundSettings.sounds), now, 0.015);
    this.crowdBus.gain.setTargetAtTime(clamp(soundSettings.crowd), now, 0.02);
  }

  /** Pull all currently sounding voices down in pitch and speed during slow motion. */
  setSlow(slow: number): void {
    const target = slowRate(slow);
    if (Math.abs(target - this.currentSlow) < 0.002) return;
    const prev = this.currentSlow;
    this.currentSlow = target;
    const now = this.ctx.currentTime;
    for (const strip of this.strips) {
      if (!strip.source || strip.until <= now || strip.realTime) continue;
      const nextRate = Math.max(0.2, strip.baseRate * target);
      strip.source.playbackRate.setTargetAtTime(nextRate, now, 0.04);
      const remaining = Math.max(0.01, strip.until - now);
      strip.until = now + remaining * (prev / target);
    }
  }

  /** Stop all currently playing one-shot voices cleanly. */
  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const strip of this.strips) {
      if (!strip.source || strip.until <= now) continue;
      strip.gain.gain.setTargetAtTime(0.0001, now, STEAL_FADE / 3);
      try { strip.source.stop(now + STEAL_FADE); } catch { /* ignore */ }
      strip.until = now;
    }
  }

  /** Trigger a sound with voice-cap enforcement, variation rotation, and stereo panning. */
  play(req: PlayRequest, reservedVoices = 0): void {
    const recipe = RECIPES[req.recipe];
    const levelDef = LEVELS[recipe.level];
    const version = req.version ?? (recipe.dual ? soundVariants[recipe.dual] : undefined);
    const fullKey = version ? `${req.cacheKey}:v${version}` : req.cacheKey;

    if (req.variation === undefined && levelDef.gateMs > 0) {
      const nowMs = performance.now();
      const prev = this.lastGate.get(fullKey) ?? -1e9;
      if (nowMs - prev < levelDef.gateMs) return;
      this.lastGate.set(fullKey, nowMs);
    }

    const variation = req.variation ?? pickVariation(this.lastVar.get(fullKey) ?? -1, VARIATIONS.length);
    this.lastVar.set(fullKey, variation);

    const entry = this.entryOf(fullKey);
    const ready = entry.takes[variation];
    if (ready) {
      this.startBuffer(ready.buffer, recipe.level, req.pan ?? 0, req.gain ?? 1, req.rate ?? 1, reservedVoices, !!req.realTime);
      this.warmRemaining(fullKey, req.recipe, req.params, version);
      return;
    }

    const requestedAt = performance.now();
    if (this.queuedRenders >= MAX_PENDING_RENDERS) return;
    void this.ensureTake(fullKey, req.recipe, req.params, variation, version, false).then((take) => {
      if (!take) return;
      if (req.variation === undefined && performance.now() - requestedAt > LATE_MS) return;
      this.startBuffer(take.buffer, recipe.level, req.pan ?? 0, req.gain ?? 1, req.rate ?? 1, reservedVoices, !!req.realTime);
      this.warmRemaining(fullKey, req.recipe, req.params, version);
    });
  }

  /** Render and play a specific variation asynchronously, returning its duration in seconds. */
  async playAsync(req: PlayRequest): Promise<number> {
    const recipe = RECIPES[req.recipe];
    const version = req.version ?? (recipe.dual ? soundVariants[recipe.dual] : undefined);
    const fullKey = version ? `${req.cacheKey}:v${version}` : req.cacheKey;
    const variation = req.variation ?? 0;
    const take = await this.ensureTake(fullKey, req.recipe, req.params, variation, version, true);
    if (!take) return 0;
    this.startBuffer(take.buffer, recipe.level, req.pan ?? 0, req.gain ?? 1, req.rate ?? 1, 0, !!req.realTime);
    const scale = req.realTime ? 1 : this.currentSlow;
    return take.buffer.duration / Math.max(0.2, (req.rate ?? 1) * scale);
  }

  private entryOf(key: string): CacheEntry {
    let entry = this.cache.get(key);
    if (!entry) {
      entry = { takes: [undefined, undefined, undefined, undefined], pending: new Map() };
      this.cache.set(key, entry);
    }
    return entry;
  }

  private ensureTake(
    key: string,
    recipeId: RecipeId,
    baseParams: Omit<RecipeParams, 'variation' | 'version'>,
    variation: number,
    version: SoundVariant | undefined,
    urgent: boolean,
  ): Promise<RenderedTake | null> {
    const entry = this.entryOf(key);
    const ready = entry.takes[variation];
    if (ready) return Promise.resolve(ready);
    const running = entry.pending.get(variation);
    if (running) return running;
    if (!urgent && this.queuedRenders >= MAX_PENDING_RENDERS) return Promise.resolve(null);

    this.queuedRenders++;
    const run = async (): Promise<RenderedTake | null> => {
      try {
        const take = await renderRecipe(recipeId, { ...baseParams, variation, version }, this.rate);
        entry.takes[variation] = take;
        return take;
      } catch {
        return null;
      } finally {
        this.queuedRenders = Math.max(0, this.queuedRenders - 1);
        entry.pending.delete(variation);
      }
    };

    const promise = this.renderChain.then(run, run);
    this.renderChain = promise.then(() => undefined, () => undefined);
    entry.pending.set(variation, promise);
    return promise;
  }

  private warmRemaining(
    key: string,
    recipeId: RecipeId,
    baseParams: Omit<RecipeParams, 'variation' | 'version'>,
    version?: SoundVariant,
  ): void {
    if (this.queuedRenders > 0) return;
    const entry = this.entryOf(key);
    for (const v of VARIATIONS) {
      if (!entry.takes[v] && !entry.pending.has(v)) {
        setTimeout(() => {
          if (this.queuedRenders === 0) void this.ensureTake(key, recipeId, baseParams, v, version, false);
        }, 32);
        return;
      }
    }
  }

  /** A piece of a finished file, among the other voices and with the same rules */
  playPiece({ clip, level, at, length, gain, pan, rate }: Piece, reservedVoices = 0): Playing | null {
    const from = Math.max(0, at), long = Math.min(length || Infinity, clip.length - from);
    if (long <= 0.001) return null;
    const strip = this.startBuffer(clip.buffer, level, pan, gain, rate, reservedVoices, false, { from: clip.from + from, long, starts: from > 0, ends: length > 0 }), source = strip?.source;
    if (!strip || !source) return null;
    return {
      stop: () => {
        const now = this.ctx.currentTime;
        // Somebody else may have this voice by now
        if (strip.source !== source || strip.until <= now) return;
        strip.gain.gain.cancelScheduledValues(now);
        strip.gain.gain.setTargetAtTime(0.0001, now, CUT.out / 2);
        try { source.stop(now + CUT.out * 3); } catch { /* it is over */ }
        strip.until = now;
      },
    };
  }

  private startBuffer(
    buffer: AudioBuffer,
    level: Level,
    pan: number,
    gainScale: number,
    rate: number,
    reservedVoices: number,
    realTime: boolean,
    /** Only a part of it, in seconds of the file */
    piece?: { from: number; long: number; starts: boolean; ends: boolean },
  ): ActiveStrip | null {
    const now = this.ctx.currentTime;
    const { priority, most } = LEVELS[level];
    const maxTotal = Math.max(1, MAX_VOICES - reservedVoices);
    const index = chooseVoiceSlot(this.strips, now, level, priority, most, maxTotal);
    if (index < 0) return null;

    const strip = this.strips[index] ?? this.createStrip();
    let sameActive = 0;
    for (const s of this.strips) {
      if (s.until > now && s.level === level) sameActive++;
    }

    let startAt = now;
    if (strip.until > now && strip.source) {
      strip.gain.gain.setTargetAtTime(0.0001, now, STEAL_FADE / 3);
      try { strip.source.stop(now + STEAL_FADE); } catch { /* ignore */ }
      startAt = now + STEAL_FADE;
    }

    const baseRate = rate * (1 + (Math.random() * 2 - 1) * 0.02);
    const finalRate = Math.max(0.2, baseRate * (realTime ? 1 : this.currentSlow));
    const densityScale = 1 / Math.sqrt(1 + 0.25 * Math.min(sameActive, most - 1));
    const finalGain = Math.max(0, gainScale * densityScale * (1 + (Math.random() * 2 - 1) * 0.05));

    strip.gain.gain.cancelScheduledValues(startAt);
    const lasts = (piece?.long ?? buffer.duration) / finalRate;
    if (piece?.starts) strip.gain.gain.setValueAtTime(0, startAt).linearRampToValueAtTime(finalGain, startAt + CUT.in);
    if (!piece?.starts) strip.gain.gain.setValueAtTime(finalGain, startAt);
    if (piece?.ends) strip.gain.gain.setValueAtTime(finalGain, startAt + Math.max(CUT.in, lasts - CUT.out)).linearRampToValueAtTime(0, startAt + Math.max(CUT.in * 2, lasts));
    strip.pan.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startAt);

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(finalRate, startAt);
    src.connect(strip.gain);
    if (piece) src.start(startAt, piece.from, piece.long); else src.start(startAt);

    strip.source = src;
    strip.baseRate = baseRate;
    strip.realTime = realTime;
    strip.level = level;
    strip.priority = priority;
    strip.until = startAt + lasts;
    return strip;
  }

  private createStrip(): ActiveStrip {
    const gain = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();
    gain.connect(pan).connect(this.sfxBus);
    const strip: ActiveStrip = {
      gain,
      pan,
      source: null,
      baseRate: 1,
      realTime: false,
      priority: 0,
      level: 'step',
      until: 0,
    };
    this.strips.push(strip);
    return strip;
  }
}
