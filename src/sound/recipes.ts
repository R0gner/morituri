/**
 * Pure sound recipes for every Morituri event, weapon, material pair, flight hum, and crowd cue.
 * Each recipe schedules Web Audio nodes into any BaseAudioContext from physical parameters
 * (material, weight, force, variation, optional A/B version) without touching global audio state.
 */
import {
  DARK_MATERIALS,
  DARK_WEAPON_AUDIO,
  MATERIALS,
  WEAPON_AUDIO,
  darkMaterialPair,
  materialPair,
  type Material,
  type StrikeWeapon,
} from './materials';
import { measureBuffer, type SoundMetrics } from './measure';
import type { DualSoundId, SoundVariant } from './settings';
import { Synth, hashSeed, makeRand, softCeilingCurve } from './synth';

export interface LevelDef {
  /** Target K-weighted loudness in dB. */
  db: number;
  /** Higher priority wins when the 24-voice cap is reached. */
  priority: number;
  /** Maximum concurrent instances of this level. */
  most: number;
  /** Minimum ms between consecutive triggers of the same recipe. */
  gateMs: number;
  /** True allows sub-65 Hz bass energy. */
  deep?: boolean;
}

export const LEVELS = {
  signal: { db: -12, priority: 10, most: 2, gateMs: 80, deep: true },
  death: { db: -11, priority: 10, most: 3, gateMs: 40, deep: true },
  killHit: { db: -12, priority: 9, most: 4, gateMs: 25, deep: true },
  blockSpecial: { db: -12.5, priority: 9, most: 4, gateMs: 25, deep: true },
  catchDeflect: { db: -13.5, priority: 9, most: 4, gateMs: 25 },
  clash: { db: -13.5, priority: 8, most: 4, gateMs: 28 },
  bluntHit: { db: -15, priority: 8, most: 4, gateMs: 25, deep: true },
  block: { db: -15, priority: 8, most: 4, gateMs: 25 },
  bodyHeavy: { db: -16, priority: 7, most: 4, gateMs: 35, deep: true },
  arena: { db: -16, priority: 7, most: 4, gateMs: 35, deep: true },
  throw: { db: -18, priority: 6, most: 5, gateMs: 25 },
  warn: { db: -19, priority: 6, most: 4, gateMs: 40 },
  swing: { db: -20, priority: 5, most: 5, gateMs: 25 },
  motion: { db: -24, priority: 5, most: 4, gateMs: 40 },
  gear: { db: -27, priority: 4, most: 4, gateMs: 35 },
  step: { db: -35, priority: 2, most: 4, gateMs: 45 },
  crowdCue: { db: -17, priority: 6, most: 2, gateMs: 80, deep: true },
  flight: { db: -19, priority: 5, most: 4, gateMs: 40 },
  winBeat: { db: -19, priority: 9, most: 1, gateMs: 0 },
  winCue: { db: -20, priority: 9, most: 2, gateMs: 0, deep: true },
  hatch: { db: -25, priority: 6, most: 4, gateMs: 0, deep: true },
} as const satisfies Record<string, LevelDef>;

export type Level = keyof typeof LEVELS;

export interface RecipeParams {
  material: Material;
  secondary?: Material;
  /** Physical weight 0..1. */
  weight: number;
  /** Impact/action force 0.2..1.5. */
  force: number;
  /** Variation index 0..3. */
  variation: number;
  /** Dual-version switch ('a' or 'b'). */
  version?: SoundVariant;
  /** Specific weapon for weapon-tuned swings/impacts. */
  weapon?: StrikeWeapon;
  /** Optional explicit duration (for incoming throws). */
  duration?: number;
  /** Extra boolean flag (e.g. shield torn, spear vs stone, draw vs win). */
  flag?: boolean;
  /** Optional per-call loudness offset in dB. */
  trimDb?: number;
}

export type RecipeId =
  | 'swing'
  | 'hitKill'
  | 'hitPommel'
  | 'hitBlunt'
  | 'clash'
  | 'block'
  | 'blockPerfect'
  | 'blockBroken'
  | 'throw'
  | 'deflect'
  | 'catch'
  | 'edge'
  | 'wallStick'
  | 'wallBounce'
  | 'land'
  | 'pickup'
  | 'drop'
  | 'roll'
  | 'step'
  | 'down'
  | 'jump'
  | 'punch'
  | 'death'
  | 'box'
  | 'stoneThrown'
  | 'stoneLands'
  | 'spearLands'
  | 'twoLeft'
  | 'roundStart'
  | 'roundOver'
  | 'winClang'
  | 'winSky'
  | 'winBoot'
  | 'winRoar'
  | 'hatchTremble'
  | 'boxRise'
  | 'boxSink'
  | 'edgeIgnite'
  | 'edgeFire'
  | 'flightHum'
  | 'crowdMurmur'
  | 'crowdHush'
  | 'crowdAngry'
  | 'crowdRoar'
  | 'crowdGasp'
  | 'crowdWin'
  | 'crowdMatchWin'
  | 'crowdCheer';

export interface Recipe {
  id: RecipeId;
  level: Level;
  /** Maximum offline render window in seconds. */
  len: number;
  /** Offline render window for a sound with its own character inside a mixed recipe. */
  lenFor?: (params: RecipeParams) => number;
  /** Optional dB trim relative to its level. */
  trim?: number;
  /** dB trim for a sound with its own loudness target inside a mixed recipe. */
  trimFor?: (params: RecipeParams) => number;
  /** Dual-version key if this recipe has two distinct interpretations. */
  dual?: DualSoundId;
  /** Pure scheduling function into any BaseAudioContext. */
  paint(ctx: BaseAudioContext, out: AudioNode, params: RecipeParams): void;
}

const VARIATION_COUNT = 4;
export const VARIATIONS = [0, 1, 2, 3] as const;

/** Safe peak ceiling (-1.2 dBFS = 0.871 linear) so every rendered take stays strictly <= -1.0 dBFS. */
const PEAK_CEILING = 0.87;
const CREST_LIMIT_DB = 17.5;

/** How narrow the rush of air around a weapon may be: narrower, and it whistles a tone */
const AIR = 0.9;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function synthFor(ctx: BaseAudioContext, out: AudioNode, key: string, variation: number): Synth {
  const idx = ((variation % VARIATION_COUNT) + VARIATION_COUNT) % VARIATION_COUNT;
  return new Synth(ctx, out, makeRand(hashSeed(key, idx)));
}

/** Pitch/timbre offset per variation index so the 4 variations are guaranteed to differ. */
function varPitch(variation: number, spread = 0.06): number {
  const offsets = [-1, -0.32, 0.36, 1];
  const o = offsets[((variation % 4) + 4) % 4] ?? 0;
  return 1 + o * spread;
}

/** Non-monotonic pitch offset so consecutive takes of a reworked sound never form an ascending scale. */
function shuffledVarPitch(variation: number, spread = 0.06): number {
  const offsets = [-0.42, 0.88, -0.96, 0.38];
  const o = offsets[((variation % 4) + 4) % 4] ?? 0;
  return 1 + o * spread;
}

function weaponOf(p: RecipeParams): typeof WEAPON_AUDIO[StrikeWeapon] {
  return WEAPON_AUDIO[p.weapon ?? 'sword'];
}

function darkWeaponOf(p: RecipeParams): typeof WEAPON_AUDIO[StrikeWeapon] {
  return DARK_WEAPON_AUDIO[p.weapon ?? 'sword'];
}

const DARK_HIT_BLUNT = new Set<StrikeWeapon>(['roundShield', 'largeShield', 'stone']);
const DARK_THROWS = new Set<StrikeWeapon>(['greatsword', 'roundShield', 'stone']);
const DARK_WALL_BOUNCE = new Set<StrikeWeapon>(['sword', 'roundShield']);

function isDarkHitBlunt(p: RecipeParams): boolean {
  return p.weapon !== undefined && DARK_HIT_BLUNT.has(p.weapon);
}

function isIronOnWood(p: RecipeParams): boolean {
  const a = p.material;
  const b = p.secondary ?? p.material;
  return (a === 'iron' && b === 'wood') || (a === 'wood' && b === 'iron');
}

function isWoodOrTornBlock(p: RecipeParams): boolean {
  const shield = p.secondary ?? 'bronze';
  return shield === 'wood' || !!p.flag;
}

function isDarkThrow(p: RecipeParams): boolean {
  return p.weapon !== undefined && DARK_THROWS.has(p.weapon);
}

function isDarkWallBounce(p: RecipeParams): boolean {
  return p.weapon !== undefined && DARK_WALL_BOUNCE.has(p.weapon);
}

function isDarkWinClang(p: RecipeParams): boolean {
  const pair = materialPair(p.material, p.secondary ?? p.material);
  return pair.kind === 'ironBronze' || pair.kind === 'ironWood';
}

/** Build a pure offline-renderable crowd vocal formant wash with realistic vocal lowpass ceiling. */
function paintCrowdBed(
  s: Synth,
  len: number,
  vol: number,
  formants: readonly number[],
  q: number,
  brightness: number,
  attack: number,
  version: SoundVariant,
): void {
  const lp = s.ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  lp.frequency.value = Math.max(950, Math.min(4800, 2900 * brightness * (version === 'b' ? 1.18 : 0.92)));
  lp.connect(s.out);
  const bed = new Synth(s.ctx, lp, s.rand, s.start);

  const shift = version === 'b' ? 1.24 : 0.94;
  const formQ = version === 'b' ? q * 1.45 : q;
  formants.forEach((f, i) => {
    const hz = f * shift * bed.jitter(0.06);
    const fEnd = hz * bed.jitter(0.1);
    const v = (vol / (1 + i * 0.42)) * (i >= 2 ? brightness : 1);
    bed.burst(len, v, 'bandpass', hz, fEnd, formQ, 0, attack);
  });
  bed.burst(len, vol * 0.45, 'lowpass', 460 * brightness, 320 * brightness, 0.8, 0, attack);
}

/** Build a dark, distant colosseum crowd murmur/swell: warm low-mid vocal bands, gentle organic babble, zero wind hiss. */
function paintDistantCrowdBed(
  s: Synth,
  len: number,
  vol: number,
  formants: readonly number[],
  q: number,
  brightness: number,
  attack: number,
  version: SoundVariant,
): void {
  const lp = s.ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.65;
  lp.frequency.value = Math.max(760, Math.min(1650, 1280 * brightness * (version === 'b' ? 1.15 : 0.94)));
  lp.connect(s.out);
  const bed = new Synth(s.ctx, lp, s.rand, s.start);

  const shift = version === 'b' ? 1.16 : 0.94;
  const formQ = version === 'b' ? q * 1.25 : q;
  formants.forEach((f, i) => {
    const hz = Math.min(1250, f * shift * bed.jitter(0.05));
    const fEnd = hz * bed.jitter(0.04);
    const v = (vol / (1 + i * 0.45)) * (i >= 2 ? brightness * 0.72 : 1);
    bed.burst(len, v, 'bandpass', hz, fEnd, formQ, 0, attack);
  });
  // Warm chest/stadium body underneath all distant voices
  bed.burst(len, vol * 0.85, 'lowpass', 340 * brightness, 240 * brightness, 0.7, 0, attack);
  // Layered micro-swells at staggered offsets for dense human chatter texture without single claps or wind sweep
  const waves = Math.max(4, Math.round(len * 4.5));
  for (let i = 0; i < waves; i++) {
    const at = (i / waves) * len * 0.78 + bed.rand() * 0.06;
    const wLen = Math.min(len - at, 0.24 + bed.rand() * 0.26);
    if (wLen < 0.08) continue;
    const f = (220 + bed.rand() * 520) * shift;
    bed.burst(wLen, vol * 0.26, 'bandpass', f, f * bed.jitter(0.05), 1.8, at, wLen * 0.42);
  }
}


export const RECIPES: Readonly<Record<RecipeId, Recipe>> = {
  swing: {
    id: 'swing',
    level: 'swing',
    len: 0.5,
    lenFor: (p) => (p.weapon === 'sword' ? 0.48 : 0.5),
    trimFor: (p) => (p.weapon === 'sword' ? -2 : 0),
    paint(ctx, out, p) {
      if (p.weapon === 'sword') {
        const w = darkWeaponOf(p);
        const vp = shuffledVarPitch(p.variation, 0.065);
        const s = synthFor(ctx, out, `swing:${p.weapon ?? p.material}`, p.variation);
        const len = Math.max(0.1, w.swingLen * s.jitter(0.07));
        const f0 = w.swingFreq[0] * vp * s.jitter(0.05);
        const f1 = w.swingFreq[1] * vp * s.jitter(0.05);
        const vol = 0.65 * (0.75 + 0.35 * p.force);

        // Core air cut: spear slices tight/crisp, gladius cuts quick, greatsword/halberd sweep deep/slow
        s.whoosh(len, vol, f0, f1, Math.min(AIR, w.swingQ), 0, w.weight > 0.75 ? 0.48 : 0.32, 1.45);
        // Warm mid-body air movement so light weapons feel solid rather than papery hiss
        if (w.weight < 0.7) {
          s.whoosh(len * 0.95, vol * 0.42, f0 * 0.44, f1 * 0.38, 0.8, 0.006, 0.38, 1.45);
        }

        // Heavy body air displacement beneath two-handed swings and large shield
        if (w.weight >= 0.7) {
          s.whoosh(len * 1.05, vol * 0.62, f0 * 0.46, f1 * 0.52, 0.85, 0.01, 0.5, 1.45);
          s.burst(len * 0.85, vol * 0.25, 'lowpass', 220 * vp, 110 * vp, 0.7, 0.015, len * 0.35);
        }
        // Only air: a blade rings when it meets something
        if (w.material === 'bronze') {
          s.whoosh(len * 0.9, vol * 0.3, f0 * 1.35, f1 * 1.1, AIR, 0.01, 0.35, 1.45);
        }
        return;
      }
      const w = weaponOf(p);
      const vp = varPitch(p.variation, 0.055);
      const s = synthFor(ctx, out, `swing:${p.weapon ?? p.material}`, p.variation);
      const len = Math.max(0.11, w.swingLen * s.jitter(0.06));
      const f0 = w.swingFreq[0] * vp * s.jitter(0.04);
      const f1 = w.swingFreq[1] * vp * s.jitter(0.04);
      const vol = 0.65 * (0.75 + 0.35 * p.force);

      // Core air cut: spear hisses narrowly, gladius cuts bright/short, greatsword/halberd sweep low/slow
      s.whoosh(len, vol, f0, f1, Math.min(AIR, w.swingQ), 0, w.weight > 0.75 ? 0.48 : 0.32);

      // Heavy body air displacement beneath two-handed swings and large shield
      if (w.weight >= 0.7) {
        s.whoosh(len * 1.05, vol * 0.55, f0 * 0.48, f1 * 0.55, 1.0, 0.01, 0.5);
        s.tone('sine', 95 * vp, 58 * vp, len * 0.85, vol * 0.22, 0.02, { attack: len * 0.35 });
      }
      // Only air: a blade rings when it meets something
      if (w.material === 'bronze') {
        s.whoosh(len * 0.9, vol * 0.3, f0 * 1.5, f1 * 1.25, AIR, 0.01, 0.35);
      }

    },
  },

  hitKill: {
    id: 'hitKill',
    level: 'killHit',
    len: 0.46,
    dual: 'hitKill',
    paint(ctx, out, p) {
      const w = weaponOf(p);
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `hitKill:${p.weapon ?? p.material}:${version}`, p.variation);
      const heavy = 0.7 + 0.55 * clamp01(p.weight);
      const vol = 0.85 * (0.8 + 0.3 * p.force);

      // Sharp blade entry transient
      s.burst(0.045, vol * 0.72, 'bandpass', w.swingFreq[1] * 1.25 * vp, w.swingFreq[0] * 0.9, 1.2, 0, 0.0008);

      // Driven low chest thump + flesh impact (Version A = wet visceral cleave, Version B = dry punchy cut)
      s.driven(version === 'a' ? 2.4 : 3.0, 0.82, (d) => {
        d.fleshHit(660 * (1.25 - 0.45 * p.weight) * vp, 0.24 * heavy, vol * 0.95, version === 'a', 0.004);
      });

      if (version === 'b') {
        s.crack(1950 * vp, vol * 0.55, 0, 0.01);
        s.thump(155 * vp, 48 * vp, 0.17 * heavy, vol * 0.75, 0.004, 0.036);
      }
    },
  },

  hitPommel: {
    id: 'hitPommel',
    level: 'bluntHit',
    len: 0.34,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `hitPommel:${p.weapon ?? p.material}`, p.variation);
      const vol = 0.8 * (0.75 + 0.35 * p.force);

      // Non-lethal pommel/haft hit: distinct wooden knock + dull blunt body thud
      s.woodKnock([290 * vp, 640 * vp], 0.11, vol * 0.7, 0);
      s.driven(2.0, 0.78, (d) => {
        d.fleshHit(480 * vp, 0.16, vol * 0.85, false, 0.004);
      });
    },
  },

  hitBlunt: {
    id: 'hitBlunt',
    level: 'bluntHit',
    len: 0.36,
    lenFor: (p) => (isDarkHitBlunt(p) ? 0.32 : 0.36),
    paint(ctx, out, p) {
      if (isDarkHitBlunt(p)) {
        const w = darkWeaponOf(p);
        const vp = shuffledVarPitch(p.variation, 0.075);
        const s = synthFor(ctx, out, `hitBlunt:${p.weapon ?? p.material}`, p.variation);
        const vol = 0.84 * (0.75 + 0.35 * p.force);
        const base = (480 - 180 * clamp01(p.weight)) * vp;

        s.driven(2.1, 0.82, (d) => {
          d.dullFleshHit(base, 0.14 + 0.11 * p.weight, vol * 0.92, false, 0.002);
        });
        if (w.material === 'bronze') {
          s.thuddingWoodKnock([190 * vp, 410 * vp], 0.1, vol * 0.55, 0);
          s.forgedMetalRing('bronze', 310 * vp, 0.12, vol * 0.18, 0.002, 0.03);
        }
        if (w.material === 'wood') {
          s.thuddingWoodKnock(DARK_MATERIALS.wood.bodyModes.map((m) => m * 0.85 * vp), 0.13, vol * 0.8, 0);
        }
        if (w.material === 'stone') {
          s.heavyStoneHit(w.fundamental * vp, 0.14, vol * 0.68, 0);
        }
        if (w.material === 'flesh') {
          // Dull bare fist: dark muted skin/chest thud without sharp high click
          s.burst(0.022, vol * 0.45, 'lowpass', 480 * vp, 160 * vp, 0.8, 0, 0.0015);
        }
        return;
      }
      const w = weaponOf(p);
      const vp = varPitch(p.variation, 0.065);
      const s = synthFor(ctx, out, `hitBlunt:${p.weapon ?? p.material}`, p.variation);
      const vol = 0.82 * (0.75 + 0.35 * p.force);
      const base = (580 - 220 * clamp01(p.weight)) * vp;

      s.driven(2.3, 0.8, (d) => {
        d.fleshHit(base, 0.15 + 0.12 * p.weight, vol * 0.9, false, 0.003);
      });
      if (w.material === 'bronze') {
        s.woodKnock(MATERIALS.wood.bodyModes.map((m) => m * vp), 0.11, vol * 0.45, 0);
      }
      if (w.material === 'wood') {
        s.woodKnock(MATERIALS.wood.bodyModes.map((m) => m * 0.85 * vp), 0.16, vol * 0.75, 0);
      }
      if (w.material === 'stone') {
        s.stoneHit(w.fundamental * vp, 0.15, vol * 0.65, 0);
      }
      if (w.material === 'flesh') {
        s.crack(1450 * vp, vol * 0.36, 0, 0.009);
      }

    },
  },

  clash: {
    id: 'clash',
    level: 'clash',
    len: 0.72,
    dual: 'clash',
    lenFor: (p) => (isIronOnWood(p) ? 0.54 : 0.72),
    paint(ctx, out, p) {
      if (isIronOnWood(p)) {
        const version = p.version ?? 'a';
        const pair = darkMaterialPair(p.material, p.secondary ?? p.material);
        const vp = shuffledVarPitch(p.variation, 0.075);
        const s = synthFor(ctx, out, `clash:${pair.kind}:${version}`, p.variation);
        const isBronze = pair.ringMaterial === 'bronze';
        const fBase = (isBronze ? 370 - 95 * clamp01(p.weight) : 920 - 310 * clamp01(p.weight)) * vp;
        const vol = 0.86 * (0.75 + 0.35 * p.force);

        // Hard forged impact transient: crisp steel bite for metal, dry timber clack for wood
        if (pair.ringMix > 0.35) {
          s.driven(2.8, 0.84, (d) => {
            d.burst(0.028, vol * (version === 'b' ? 0.94 : 0.84), 'bandpass', 2700 * pair.brightness * vp, 1080 * vp, 1.3, 0, 0.0005);
            d.thump(195 * vp, 72 * vp, 0.08, vol * (version === 'b' ? 0.88 : 0.54), 0, 0.022);
          });
        } else {
          s.burst(0.022, vol * 0.62, 'lowpass', 960 * vp, 310 * vp, 1.1, 0, 0.0008);
          s.thump(175 * vp, 68 * vp, 0.09, vol * 0.72, 0, 0.022);
        }

        if (pair.ringMix > 0) {
          // Iron on iron: hard forged steel clash with quick end. Bronze: short and dark. Iron on wood: wood dominates.
          const baseLen = isBronze ? 0.27 + 0.08 * p.weight : 0.17 + 0.06 * p.weight;
          const ringLen = version === 'a' ? baseLen : baseLen * 0.65;
          const ringVol = vol * pair.ringMix * (version === 'a' ? (isBronze ? 0.5 : 0.56) : 0.28);
          s.forgedMetalRing(pair.ringMaterial, fBase, ringLen, ringVol, 0.001, 0.03);
          if (pair.ringMix > 0.4) {
            s.forgedMetalRing(pair.ringMaterial, fBase * 1.47 * s.jitter(0.035), ringLen * 0.7, ringVol * 0.62, 0.002, 0.035);
          }
        }
        if (pair.woodMix > 0.15) {
          const modes = DARK_MATERIALS.wood.bodyModes.map((m) => m * (1.05 - 0.3 * p.weight) * vp);
          s.thuddingWoodKnock(modes, 0.11, vol * pair.woodMix * 0.92, 0);
        }
        return;
      }
      const version = p.version ?? 'a';
      const pair = materialPair(p.material, p.secondary ?? p.material);
      const vp = varPitch(p.variation, 0.065);
      const s = synthFor(ctx, out, `clash:${pair.kind}:${version}`, p.variation);
      const fBase = (980 - 440 * clamp01(p.weight)) * vp;
      const vol = 0.82 * (0.75 + 0.35 * p.force);

      // Initial spark for metallic clashes, or warm mid clack for wood-on-wood
      if (pair.ringMix > 0.25) {
        s.crack(3200 * pair.brightness * vp, vol * (version === 'b' ? 0.78 : 0.58), 0, 0.011);
      } else {
        s.burst(0.022, vol * 0.52, 'bandpass', 950 * vp, 480 * vp, 2.2, 0, 0.0008);
      }

      if (pair.ringMix > 0) {
        const ringLen = version === 'a' ? 0.26 + 0.12 * p.weight : 0.14 + 0.08 * p.weight;
        const ringVol = vol * pair.ringMix * (version === 'a' ? 0.52 : 0.3);
        s.ringingMetalRing(pair.ringMaterial, fBase, ringLen, ringVol, 0.001, 0.025);
        s.ringingMetalRing(pair.ringMaterial, fBase * 1.37 * s.jitter(0.03), ringLen * 0.72, ringVol * 0.68, 0.003, 0.03);
      }
      if (pair.woodMix > 0.15) {
        const modes = MATERIALS.wood.bodyModes.map((m) => m * (1.1 - 0.35 * p.weight) * vp);
        s.woodKnock(modes, 0.14, vol * pair.woodMix * 0.85, 0);
      }
      if (version === 'b') {
        s.driven(3.2, 0.78, (d) => {
          d.thump(210 * vp, 72 * vp, 0.12, vol * 0.85, 0, 0.028);
          d.burst(0.055, vol * 0.85, 'bandpass', fBase * 1.9, fBase * 0.7, 1.8, 0, 0.0008);
        });
      } else {
        s.thump(190 * vp, 85 * vp, 0.09, vol * (pair.ringMix > 0 ? 0.42 : 0.75), 0, 0.024);
      }

    },
  },

  block: {
    id: 'block',
    level: 'block',
    len: 0.56,
    lenFor: (p) => (isWoodOrTornBlock(p) ? 0.44 : 0.56),
    trimFor: (p) => (isWoodOrTornBlock(p) ? 0.5 : 0),
    paint(ctx, out, p) {
      if (isWoodOrTornBlock(p)) {
        const shieldMat = p.secondary ?? 'bronze';
        const pair = darkMaterialPair(p.material, shieldMat);
        const vp = shuffledVarPitch(p.variation, 0.07);
        const s = synthFor(ctx, out, `block:${p.material}:${shieldMat}:${p.flag ? 1 : 0}`, p.variation);
        const vol = 0.85 * (0.75 + 0.35 * p.force);
        const f = (shieldMat === 'bronze' ? 320 : 210) * vp;

        // Solid arm-backed shield impact first
        s.driven(2.4, 0.84, (d) => {
          d.thump(155 * vp, 50 * vp, 0.13, vol * 0.86, 0, 0.032);
          d.burst(0.034, vol * 0.72, 'bandpass', 1750 * pair.brightness * vp, 560 * vp, 1.2, 0, 0.0008);
        });
        if (shieldMat === 'bronze') {
          // Wooden backing knock + short dark bronze hum
          s.thuddingWoodKnock([185 * vp, 410 * vp], 0.09, vol * 0.52, 0);
          s.forgedMetalRing('bronze', f, 0.19, vol * 0.34, 0.001, 0.028);
          if (p.material === 'iron') s.forgedMetalRing('iron', 840 * vp, 0.085, vol * 0.15, 0.001, 0.035);
        } else {
          // Dull wooden shield with a short solid knock and brief blade bite
          s.thuddingWoodKnock(DARK_MATERIALS.wood.bodyModes.map((m) => m * 0.9 * vp), 0.12, vol * 0.92, 0);
          if (p.material === 'iron') s.burst(0.018, vol * 0.35, 'bandpass', 1950 * vp, 900 * vp, 1.4, 0, 0.0006);
        }
        // Axe wrenching the shield out of the hand: crunchy wood tear + yank
        if (p.flag) {
          s.thuddingWoodKnock([240 * vp, 520 * vp, 980 * vp], 0.09, vol * 0.65, 0.032);
          s.burst(0.085, vol * 0.45, 'bandpass', 640 * vp, 260 * vp, 1.3, 0.04, 0.008);
          s.whoosh(0.16, vol * 0.42, 240 * vp, 680 * vp, 1.1, 0.055, 0.45, 1.45);
        }
        return;
      }
      const shieldMat = p.secondary ?? 'bronze';
      const pair = materialPair(p.material, shieldMat);
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `block:${p.material}:${shieldMat}:${p.flag ? 1 : 0}`, p.variation);
      const vol = 0.82 * (0.75 + 0.35 * p.force);
      const f = (shieldMat === 'bronze' ? 470 : 280) * vp;

      s.driven(2.2, 0.78, (d) => {
        d.thump(175 * vp, 58 * vp, 0.14, vol * 0.78, 0, 0.034);
        d.burst(0.045, vol * 0.7, 'bandpass', 2200 * pair.brightness, 700, 1.4, 0, 0.001);
      });
      if (shieldMat === 'bronze') {
        s.ringingMetalRing('bronze', f, 0.24, vol * 0.36, 0.002, 0.022);
        if (p.material === 'iron') s.ringingMetalRing('iron', 1040 * vp, 0.14, vol * 0.16, 0.001, 0.03);
      } else {
        s.woodKnock(MATERIALS.wood.bodyModes.map((m) => m * 0.9 * vp), 0.15, vol * 0.82, 0);
      }
      // Axe wrenching the shield out of the hand
      if (p.flag) {
        s.woodKnock([360 * vp, 790 * vp], 0.08, vol * 0.4, 0.05);
        s.whoosh(0.18, vol * 0.32, 320, 960, 1.6, 0.05, 0.45);
      }

    },
  },

  blockPerfect: {
    id: 'blockPerfect',
    level: 'blockSpecial',
    len: 0.78,
    dual: 'blockPerfect',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.045);
      const s = synthFor(ctx, out, `blockPerfect:${p.secondary ?? 'bronze'}:${version}`, p.variation);
      const vol = 0.85 * (0.8 + 0.3 * p.force);

      s.crack(3600 * vp, vol * 0.75, 0, 0.01);
      if (version === 'a') {
        // Heroic bronze/steel parrying chime that rings clearly above the fray
        const f = (p.secondary === 'wood' ? 740 : 620) * vp;
        s.ringingMetalRing('bronze', f, 0.32, vol * 0.48, 0.001, 0.014);
        s.ringingMetalRing('iron', f * 2.02, 0.2, vol * 0.26, 0.002, 0.018);
        s.thump(220 * vp, 85 * vp, 0.1, vol * 0.55, 0, 0.024);
      } else {
        // Tight dry deflect snap + bright short steel ping
        s.driven(3.4, 0.85, (d) => {
          d.thump(280 * vp, 92 * vp, 0.09, vol * 0.85, 0, 0.02);
          d.burst(0.035, vol * 0.9, 'bandpass', 4200 * vp, 1600 * vp, 2.2, 0, 0.0006);
        });
        s.ringingMetalRing('iron', 1840 * vp, 0.16, vol * 0.36, 0.002, 0.02);
        s.whoosh(0.14, vol * 0.42, 900 * vp, 3100 * vp, 2.4, 0.015, 0.3);
      }
    },
  },

  blockBroken: {
    id: 'blockBroken',
    level: 'blockSpecial',
    len: 0.65,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `blockBroken:${p.material}:${p.secondary ?? 'wood'}`, p.variation);
      const vol = 0.88;

      // Heavy shattering slam + wood splinters + buckled rim groan
      s.driven(3.5, 0.85, (d) => {
        d.thump(150 * vp, 38 * vp, 0.32, vol * 1.0, 0, 0.06);
        d.burst(0.14, vol * 0.9, 'lowpass', 2400, 180, 0.85, 0, 0.001);
      });
      s.woodKnock([185 * vp, 410 * vp, 920 * vp, 1650 * vp], 0.22, vol * 0.85, 0);
      s.woodKnock([240 * vp, 530 * vp, 1080 * vp], 0.1, vol * 0.4, 0.11);
      s.dust(0.3, vol * 0.4, 900 * vp, 0.02);
      if (p.secondary === 'bronze') s.ringingMetalRing('bronze', 390 * vp, 0.24, vol * 0.26, 0.006, 0.035);
    },
  },

  throw: {
    id: 'throw',
    level: 'throw',
    len: 0.34,
    lenFor: (p) => (isDarkThrow(p) ? 0.32 : 0.34),
    trimFor: (p) => (isDarkThrow(p) ? -2 : 0),
    paint(ctx, out, p) {
      if (isDarkThrow(p)) {
        const w = darkWeaponOf(p);
        const vp = shuffledVarPitch(p.variation, 0.07);
        const s = synthFor(ctx, out, `throw:${p.weapon ?? p.material}`, p.variation);
        const len = 0.15 + 0.13 * w.weight;
        const vol = 0.78 * (0.75 + 0.3 * p.force);

        // Whipping release with mid-body air weight
        s.whoosh(len, vol, w.swingFreq[0] * vp, Math.min(2200, w.swingFreq[1]) * vp, Math.min(AIR, w.swingQ), 0, 0.34, 1.45);
        s.whoosh(len * 0.9, vol * 0.44, 340 * vp, 720 * vp, 0.8, 0.006, 0.38, 1.45);
        if (w.weight > 0.65) {
          s.thump(125 * vp, 64 * vp, 0.1, vol * 0.42, 0, 0.028);
        }
        return;
      }
      const w = weaponOf(p);
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `throw:${p.weapon ?? p.material}`, p.variation);
      const len = 0.16 + 0.14 * w.weight;
      const vol = 0.78 * (0.75 + 0.3 * p.force);

      // Fast whipping release higher than a melee swing
      s.whoosh(len, vol, w.swingFreq[0] * vp, Math.min(2600, w.swingFreq[1]) * vp, Math.min(AIR, w.swingQ), 0, 0.34);
      s.burst(0.05, vol * 0.36, 'bandpass', 900 * vp, 500 * vp, 0.8, 0.01, 0.01);
      if (w.weight > 0.65) {
        s.thump(130 * vp, 68 * vp, 0.11, vol * 0.4, 0, 0.03);
      }

    },
  },

  deflect: {
    id: 'deflect',
    level: 'catchDeflect',
    len: 0.36,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.07);
      const s = synthFor(ctx, out, `deflect:${p.material}`, p.variation);
      const vol = 0.85;
      const ringMat: Material = p.material === 'bronze' ? 'bronze' : 'iron';

      // Hard gritty batting impact + short dark metal clack + weapon whipping away
      s.driven(2.8, 0.84, (d) => {
        d.burst(0.022, vol * 0.8, 'bandpass', 2400 * vp, 960 * vp, 1.3, 0, 0.0006);
        d.thump(210 * vp, 78 * vp, 0.075, vol * 0.68, 0, 0.018);
      });
      s.forgedMetalRing(ringMat, (ringMat === 'bronze' ? 380 : 760) * vp, 0.13, vol * 0.34, 0, 0.032);
      s.whoosh(0.16, vol * 0.56, 560 * vp, 1750 * vp, 1.4, 0.016, 0.28, 1.45);
    },
  },

  catch: {
    id: 'catch',
    level: 'catchDeflect',
    len: 0.24,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.07);
      const s = synthFor(ctx, out, `catch:${p.material}`, p.variation);
      const vol = 0.82;

      // Firm bare-hand leather/palm smack + tight stop of the caught weapon
      s.dullFleshHit(620 * vp, 0.085, vol * 0.85, false, 0);
      s.burst(0.03, vol * 0.55, 'bandpass', 1250 * vp, 620 * vp, 0.9, 0.002, 0.001);
      s.thuddingWoodKnock([260 * vp, 560 * vp], 0.065, vol * 0.45, 0.005);
    },
  },

  edge: {
    id: 'edge',
    level: 'warn',
    len: 0.32,
    trim: -1,
    dual: 'edge',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = shuffledVarPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `edge:${version}`, p.variation);
      const vol = 0.74;

      if (version === 'a') {
        // Dark sweeping air rush across the open edge
        s.whoosh(0.24, vol * 0.88, 280 * vp, 980 * vp, 1.0, 0, 0.45, 1.45);
      } else {
        s.whoosh(0.22, vol * 0.56, 480 * vp, 1500 * vp, 1.8, 0, 0.42, 1.45);
        s.tone('sine', 420 * vp, 640 * vp, 0.18, vol * 0.24, 0.01, { attack: 0.05, fm: [2.01, 0.25] });
      }
    },
  },

  wallStick: {
    id: 'wallStick',
    level: 'arena',
    len: 0.32,
    trim: -1,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.07);
      const s = synthFor(ctx, out, `wallStick:${p.weapon ?? 'spear'}`, p.variation);
      const vol = 0.84;
      const shaftHz = (p.weight > 0.6 ? 112 : 142) * vp;

      // Sharp iron point biting solidly into timber/stone + brief, heavily damped wooden shaft shudder (no cartoon boing)
      s.driven(2.4, 0.84, (d) => {
        d.thump(165 * vp, 56 * vp, 0.11, vol * 0.78, 0, 0.025);
        d.burst(0.022, vol * 0.72, 'bandpass', 2200 * vp, 880 * vp, 1.2, 0, 0.0007);
      });
      s.thuddingWoodKnock([220 * vp, 490 * vp, 960 * vp], 0.1, vol * 0.84, 0);
      // Brief damped low wood thrum (two quick pulses, not a sustained vibrato bass note)
      s.thuddingWoodKnock([shaftHz * 1.4, shaftHz * 2.9], 0.06, vol * 0.32, 0.055);
      s.thuddingWoodKnock([shaftHz * 1.35, shaftHz * 2.7], 0.05, vol * 0.16, 0.115);
    },
  },

  wallBounce: {
    id: 'wallBounce',
    level: 'throw',
    len: 0.46,
    lenFor: (p) => (isDarkWallBounce(p) ? 0.32 : 0.46),
    trimFor: (p) => (isDarkWallBounce(p) ? -2 : 0),
    paint(ctx, out, p) {
      if (isDarkWallBounce(p)) {
        const w = darkWeaponOf(p);
        const vp = shuffledVarPitch(p.variation, 0.075);
        const s = synthFor(ctx, out, `wallBounce:${p.weapon ?? p.material}`, p.variation);
        const vol = 0.8;

        // Stone wall crunch first, then brief heavily damped weapon clatter (never a coin or cowbell ping)
        s.heavyStoneHit(440 * vp, 0.11, vol * 0.72, 0);
        if (w.material === 'iron' || w.material === 'bronze') {
          const hz = (w.material === 'bronze' ? 320 : 680) * vp;
          s.forgedMetalRing(w.material, hz, 0.095, vol * 0.24, 0.002, 0.04);
        }
        if (w.material === 'wood' || w.secondary === 'wood') {
          s.thuddingWoodKnock(DARK_MATERIALS.wood.bodyModes.map((m) => m * vp), 0.1, vol * 0.68, 0.002);
        }
        return;
      }
      const w = weaponOf(p);
      const vp = varPitch(p.variation, 0.065);
      const s = synthFor(ctx, out, `wallBounce:${p.weapon ?? p.material}`, p.variation);
      const vol = 0.8;

      // Stone wall contact + rebounding weapon material voice
      s.stoneHit(480 * vp, 0.12, vol * 0.55, 0);
      if (w.material === 'iron' || w.material === 'bronze') {
        s.ringingMetalRing(w.material, w.fundamental * vp, Math.min(0.18, w.ringLen * 0.5), vol * 0.26, 0.002, 0.03);
      }
      if (w.material === 'wood' || w.secondary === 'wood') {
        s.woodKnock(MATERIALS.wood.bodyModes.map((m) => m * vp), 0.13, vol * 0.65, 0.002);
      }

    },
  },

  land: {
    id: 'land',
    level: 'motion',
    len: 0.32,
    paint(ctx, out, p) {
      const w = weaponOf(p);
      const vp = varPitch(p.variation, 0.07);
      const s = synthFor(ctx, out, `land:${p.weapon ?? p.material}`, p.variation);
      const vol = 0.72 * (0.65 + 0.45 * w.weight);

      // Dry sand puff + dull weight of the weapon
      s.dust(0.15, vol * 0.5, 900 * vp);
      s.thump(155 * vp, 64 * vp, 0.1, vol * 0.62, 0, 0.028);
      // Sand swallows whatever would ring
      if (w.material === 'wood' || w.secondary === 'wood') s.woodKnock([280 * vp, 620 * vp], 0.08, vol * 0.4, 0.004);
    },
  },

  pickup: {
    id: 'pickup',
    level: 'gear',
    len: 0.16,
    trim: -2,
    paint(ctx, out, p) {
      const w = darkWeaponOf(p);
      const vp = shuffledVarPitch(p.variation, 0.075);
      const s = synthFor(ctx, out, `pickup:${p.weapon ?? p.material}`, p.variation);
      const vol = 0.72;

      // Quiet, short, dark leather grip and wood handle lift
      s.burst(0.055, vol * 0.56, 'lowpass', (680 - 180 * w.weight) * vp, 340 * vp, 0.8, 0, 0.01);
      s.thump(135 * vp, 72 * vp, 0.05, vol * 0.34 * (0.6 + w.weight), 0.003, 0.018);
      if (w.material === 'wood' || w.secondary === 'wood') {
        s.thuddingWoodKnock([260 * vp, 560 * vp], 0.05, vol * 0.48, 0.005);
      }
      if (w.material === 'stone') {
        s.dust(0.075, vol * 0.42, 720 * vp, 0.004);
      }
    },
  },

  drop: {
    id: 'drop',
    level: 'gear',
    len: 0.22,
    trim: -2,
    paint(ctx, out, p) {
      const w = darkWeaponOf(p);
      const vp = shuffledVarPitch(p.variation, 0.08);
      const s = synthFor(ctx, out, `drop:${p.weapon ?? p.material}`, p.variation);
      const vol = 0.72;

      s.thump(132 * vp, 60 * vp, 0.075, vol * 0.48, 0, 0.022);
      s.dust(0.11, vol * 0.44, 720 * vp, 0.004);
      if (w.material === 'wood' || w.secondary === 'wood') s.thuddingWoodKnock([220 * vp, 480 * vp], 0.065, vol * 0.46, 0.004);
    },
  },

  roll: {
    id: 'roll',
    level: 'motion',
    len: 0.42,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.07);
      const s = synthFor(ctx, out, 'roll', p.variation);
      const vol = 0.76;

      // Cloth air tumble + sliding across dry sand + shoulder push-off
      s.whoosh(0.24, vol * 0.62, 260 * vp, 720 * vp, 0.9, 0, 0.36);
      s.thump(130 * vp, 58 * vp, 0.14, vol * 0.58, 0.1, 0.04);
      s.dust(0.28, vol * 0.5, 900 * vp, 0.05);
    },
  },

  step: {
    id: 'step',
    level: 'step',
    len: 0.12,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.09);
      const s = synthFor(ctx, out, 'step', p.variation);
      const vol = 0.72;

      // A sandal in deep sand: soft and dark. With eight people there are several every second, so nothing of it may be bright.
      s.dust(0.085, vol * 0.6, 620 * vp);
      s.thump(115 * vp, 56 * vp, 0.06, vol * 0.4, 0, 0.02);
    },
  },

  down: {
    id: 'down',
    level: 'bodyHeavy',
    len: 0.44,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.065);
      const s = synthFor(ctx, out, 'down', p.variation);
      const vol = 0.85;

      // Heavy body slam into arena sand + dust scatter
      s.driven(2.4, 0.82, (d) => {
        d.thump(138 * vp, 44 * vp, 0.24, vol * 0.95, 0, 0.052);
        d.burst(0.14, vol * 0.72, 'lowpass', 980 * vp, 160, 0.85, 0, 0.002);
      });
      s.dust(0.3, vol * 0.4, 900 * vp, 0.02);
    },
  },

  jump: {
    id: 'jump',
    level: 'bodyHeavy',
    len: 0.38,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, 'jump', p.variation);
      const vol = 0.82;

      // Sand push-off + aggressive lunge whoosh + knee/body impact landing on opponent
      s.dust(0.12, vol * 0.4, 900 * vp);
      s.whoosh(0.18, vol * 0.55, 260 * vp, 920 * vp, 1.3, 0.01, 0.45);
      s.driven(2.2, 0.8, (d) => {
        d.thump(150 * vp, 52 * vp, 0.18, vol * 0.9, 0.15, 0.042);
        d.burst(0.09, vol * 0.65, 'lowpass', 1100, 190, 0.9, 0.15, 0.002);
      });
    },
  },

  punch: {
    id: 'punch',
    level: 'bluntHit',
    len: 0.26,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.075);
      const s = synthFor(ctx, out, `punch:${p.flag ? 1 : 0}`, p.variation);
      const intensity = 0.72 + 0.45 * clamp01(p.force);
      const vol = 0.84 * intensity;

      // Ground-and-pound dull meaty chest thud; flag=true adds heavy wet final crunch
      s.driven(p.flag ? 2.9 : 2.3, 0.84, (d) => {
        d.dullFleshHit((460 - 110 * clamp01(p.force)) * vp, p.flag ? 0.2 : 0.14, vol * 0.96, !!p.flag, 0);
      });
      s.burst(0.024, vol * (p.flag ? 0.55 : 0.36), 'lowpass', (p.flag ? 780 : 520) * vp, 160 * vp, 0.8, 0, 0.0015);
    },
  },

  death: {
    id: 'death',
    level: 'death',
    len: 0.68,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.075);
      const s = synthFor(ctx, out, 'death', p.variation);
      const vol = 0.9;

      // Decisive heavy fatal collapse: deep body hit + breathless dark exhale (no synthetic sawtooth voice) + body drop in sand
      s.driven(2.6, 0.86, (d) => {
        d.thump(128 * vp, 34 * vp, 0.32, vol * 0.98, 0, 0.062);
        d.burst(0.14, vol * 0.66, 'lowpass', 880 * vp, 120, 0.8, 0, 0.002);
      });
      s.breathVocal(0, 0, 0.34, vol * 0.52, [340 * vp, 680 * vp], 0.03);
      s.thump(108 * vp, 40 * vp, 0.18, vol * 0.66, 0.22, 0.042);
      s.dust(0.28, vol * 0.36, 760 * vp, 0.22);
    },
  },

  box: {
    id: 'box',
    level: 'arena',
    len: 0.62,
    paint(ctx, out, p) {
      const heavy = !!p.flag;
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `box:${heavy ? 1 : 0}`, p.variation);
      const vol = 0.82;

      // The lid of a wooden crate falls open: one short dull sound
      s.woodKnock(
        heavy ? [160 * vp, 340 * vp, 620 * vp] : [220 * vp, 460 * vp, 740 * vp],
        heavy ? 0.24 : 0.16,
        vol * 0.82,
      );
      s.thump((heavy ? 128 : 170) * vp, (heavy ? 44 : 68) * vp, heavy ? 0.26 : 0.16, vol * 0.72, 0, 0.045);
    },
  },

  stoneThrown: {
    id: 'stoneThrown',
    level: 'warn',
    len: 0.86,
    paint(ctx, out, p) {
      const isSpear = !!p.flag;
      const vp = varPitch(p.variation, 0.055);
      const s = synthFor(ctx, out, `stoneThrown:${isSpear ? 'spear' : 'stone'}`, p.variation);
      const len = Math.max(0.3, Math.min(0.82, p.duration ?? 0.78));
      const vol = 0.76;

      if (isSpear) {
        // Descending rush of air around a spear from the stands
        s.burst(len, vol * 0.85, 'bandpass', 2300 * vp, 900 * vp, 1.1, 0, len * 0.45);
      } else {
        // Falling stone, a dark rush growing closer
        s.burst(len, vol * 0.85, 'bandpass', 1100 * vp, 380 * vp, 1.1, 0, len * 0.55);
        s.tone('sine', 420 * vp, 200 * vp, len, vol * 0.15, 0.05, { attack: len * 0.45 });
      }
    },
  },

  stoneLands: {
    id: 'stoneLands',
    level: 'arena',
    len: 0.38,
    // Eight people who are dead throw one nearly every second
    trim: -7.5,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.07);
      const s = synthFor(ctx, out, 'stoneLands:stone', p.variation);
      const vol = 0.84;

      // Heavy rock slamming into dry sand
      s.heavyStoneHit(310 * vp, 0.2, vol * 0.86, 0);
      s.dust(0.24, vol * 0.46, 760 * vp, 0.01);
    },
  },

  spearLands: {
    id: 'spearLands',
    level: 'arena',
    len: 0.36,
    trim: -2,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.07);
      const s = synthFor(ctx, out, 'spearLands', p.variation);
      const vol = 0.86;

      // Crisp plunge into sand + damped ash-shaft settle (no cartoon bass boing)
      s.whoosh(0.048, vol * 0.45, 1350 * vp, 680 * vp, 1.0, 0, 0.4, 1.45);
      s.thump(155 * vp, 52 * vp, 0.13, vol * 0.78, 0.016, 0.03);
      s.thuddingWoodKnock([210 * vp, 450 * vp], 0.11, vol * 0.82, 0.016);
      s.thuddingWoodKnock([165 * vp, 340 * vp], 0.07, vol * 0.34, 0.075);
      s.dust(0.2, vol * 0.46, 780 * vp, 0.02);
    },
  },

  winClang: {
    id: 'winClang',
    level: 'winBeat',
    len: 0.64,
    lenFor: (p) => (isDarkWinClang(p) ? 0.48 : 0.64),
    paint(ctx, out, p) {
      if (isDarkWinClang(p)) {
        const pair = darkMaterialPair(p.material, p.secondary ?? p.material);
        const vp = shuffledVarPitch(p.variation, 0.055);
        const s = synthFor(ctx, out, `winClang:${pair.kind}`, p.variation);
        const force = Math.max(0.65, Math.min(1.4, p.force));
        const fBase = (pair.kind === 'ironBronze' ? 320 : pair.kind === 'ironIron' ? 560 : 250) * vp;
        const vol = 0.8 * force;

        // One deliberate weighty victory strike: heavy dull impact first, very short dark metal ring
        if (pair.ringMix > 0) s.forgedMetalRing(pair.ringMaterial, fBase, 0.16, vol * pair.ringMix * 0.28, 0.001, 0.028);
        if (pair.woodMix > 0.15) {
          const modes = DARK_MATERIALS.wood.bodyModes.map((m) => m * 0.82 * vp);
          s.thuddingWoodKnock(modes, 0.13, vol * pair.woodMix * 0.92, 0);
        }
        s.driven(2.3, 0.8, (d) => {
          d.thump(165 * vp, 54 * vp, 0.15, vol * 0.88, 0, 0.032);
          d.burst(0.035, vol * 0.56, 'bandpass', fBase * 1.9, fBase * 0.8, 1.1, 0, 0.0008);
        });
        return;
      }
      const pair = materialPair(p.material, p.secondary ?? p.material);
      const vp = varPitch(p.variation, 0.045);
      const s = synthFor(ctx, out, `winClang:${pair.kind}`, p.variation);
      const force = Math.max(0.65, Math.min(1.4, p.force));
      const fBase = (pair.kind === 'ironBronze' ? 430 : pair.kind === 'ironIron' ? 640 : 340) * vp;
      const vol = 0.78 * force;

      // One deliberate victory strike: a blow first of all, and only a little of the metal
      if (pair.ringMix > 0) s.ringingMetalRing(pair.ringMaterial, fBase, 0.2, vol * pair.ringMix * 0.3, 0.001, 0.02);
      if (pair.woodMix > 0.15) {
        const modes = MATERIALS.wood.bodyModes.map((m) => m * 0.8 * vp);
        s.woodKnock(modes, 0.16, vol * pair.woodMix * 0.9, 0);
      }
      s.driven(2.2, 0.78, (d) => {
        d.thump(185 * vp, 60 * vp, 0.16, vol * 0.85, 0, 0.032);
        d.burst(0.04, vol * 0.5, 'bandpass', fBase * 1.8, fBase * 0.8, 1.0, 0, 0.001);
      });

    },
  },

  winSky: {
    id: 'winSky',
    level: 'winCue',
    len: 0.46,
    trim: 0.5,
    paint(ctx, out, p) {
      const w = darkWeaponOf(p);
      const vp = shuffledVarPitch(p.variation, 0.05);
      const s = synthFor(ctx, out, `winSky:${p.weapon ?? p.material}`, p.variation);
      const vol = 0.82;

      // Upward thrust into the sky: air and arm weight. Nothing is met, so nothing rings.
      s.whoosh(0.18, vol * 0.58, w.swingFreq[0] * 1.05 * vp, w.swingFreq[1] * 1.05 * vp, AIR, 0, 0.4, 1.45);
      s.whoosh(0.18, vol * 0.56, 360 * vp, 920 * vp, 1.0, 0.015, 0.4, 1.45);
      s.thump(138 * vp, 68 * vp, 0.1, vol * 0.42, 0.025, 0.028);
    },
  },

  winBoot: {
    id: 'winBoot',
    level: 'winCue',
    len: 0.32,
    trim: -0.5,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, 'winBoot', p.variation);
      const vol = 0.85;

      // Dull weighty boot planted into leather armor and dry arena sand
      s.driven(2.2, 0.82, (d) => {
        d.thump(126 * vp, 44 * vp, 0.18, vol * 0.92, 0, 0.042);
        d.burst(0.09, vol * 0.72, 'lowpass', 760 * vp, 175 * vp, 0.9, 0, 0.002);
      });
      // Short leather creak + muted sand crunch
      s.burst(0.085, vol * 0.42, 'bandpass', 620 * vp, 410 * vp, 4.2, 0.012, 0.012);
      s.dust(0.16, vol * 0.4, 900 * vp, 0.006);
    },
  },

  winRoar: {
    id: 'winRoar',
    level: 'winCue',
    len: 0.34,
    trim: -3.5,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.055);
      const s = synthFor(ctx, out, `winRoar:${p.material}`, p.variation);
      const vol = 0.76;

      // Clean upward arm-spread / gear sweep without any artificial voice (the crowd answers instead)
      s.whoosh(0.24, vol * 0.72, 340 * vp, 1380 * vp, 1.4, 0, 0.46);
      s.thump(118 * vp, 64 * vp, 0.14, vol * 0.42, 0.04, 0.04);
    },
  },

  hatchTremble: {
    id: 'hatchTremble',
    level: 'hatch',
    len: 1.0,
    trim: -1.5,
    paint(ctx, out, p) {
      const heavy = !!p.flag;
      const vp = varPitch(p.variation, 0.06);
      const s = synthFor(ctx, out, `hatchTremble:${heavy ? 1 : 0}`, p.variation);
      const vol = 0.8;

      // Rumble below the sand, the leaves rattle in their frame faster and faster, sand runs into the gap
      s.driven(2.0, 0.76, (d) => {
        d.burst(0.92, vol * 0.66, 'lowpass', (heavy ? 200 : 270) * vp, (heavy ? 280 : 380) * vp, 1.1, 0, 0.3);
        d.thump((heavy ? 76 : 94) * vp, 42 * vp, 0.34, vol * 0.45, 0.02, 0.14);
      });
      for (const [i, at] of [0.06, 0.27, 0.45, 0.6, 0.72, 0.82, 0.9].entries()) s.woodKnock([(i % 2 ? 260 : 225) * vp, 510 * vp], 0.05, vol * (0.16 + i * 0.035), at);
      s.dust(0.85, vol * 0.32, 1100 * vp, 0.1);
    },
  },

  boxRise: {
    id: 'boxRise',
    level: 'hatch',
    len: 1.6,
    trim: 1.0,
    paint(ctx, out, p) {
      const heavy = !!p.flag;
      const vp = varPitch(p.variation, 0.055);
      const s = synthFor(ctx, out, `boxRise:${heavy ? 1 : 0}`, p.variation);
      const vol = 0.82;

      // The leaves fall against the walls of the shaft
      s.woodKnock([170 * vp, 360 * vp, 640 * vp], 0.13, vol * 0.6, 0.27);
      s.woodKnock([190 * vp, 405 * vp, 690 * vp], 0.11, vol * 0.45, 0.31);
      // The winch: its catch rattles over the teeth, quick at first and slower at the end, and the ropes creak
      for (let i = 0; i < 15; i++) {
        const at = 0.42 + 0.94 * (1 - (1 - i / 15) ** 0.69);
        s.crack((i % 2 ? 1500 : 1750) * vp, vol * 0.2, at, 0.01);
        s.woodKnock([(330 + i * 9) * vp, 720 * vp], 0.035, vol * 0.2, at);
      }
      s.burst(0.92, vol * 0.42, 'bandpass', (heavy ? 210 : 280) * vp, (heavy ? 390 : 520) * vp, 4.5, 0.42, 0.25);
      // And a dull stop, level with the floor
      s.woodKnock(heavy ? [140 * vp, 300 * vp, 560 * vp] : [175 * vp, 380 * vp, 640 * vp], 0.17, vol * 0.7, 1.4);
      s.thump((heavy ? 100 : 124) * vp, 48 * vp, 0.17, vol * 0.62, 1.4, 0.04);
    },
  },

  boxSink: {
    id: 'boxSink',
    level: 'hatch',
    len: 0.92,
    trim: -0.5,
    paint(ctx, out, p) {
      const heavy = !!p.flag;
      const vp = varPitch(p.variation, 0.055);
      const s = synthFor(ctx, out, `boxSink:${heavy ? 1 : 0}`, p.variation);
      const vol = 0.8;

      // The rope runs out, the platform sits down far below, and the leaves close
      s.burst(0.48, vol * 0.5, 'bandpass', (heavy ? 460 : 600) * vp, (heavy ? 170 : 230) * vp, 2.6, 0, 0.12);
      s.thump((heavy ? 84 : 100) * vp, 40 * vp, 0.16, vol * 0.45, 0.47, 0.04);
      s.woodKnock([185 * vp, 390 * vp, 680 * vp], 0.13, vol * 0.7, 0.73);
      s.dust(0.14, vol * 0.3, 1200 * vp, 0.74);
    },
  },

  edgeIgnite: {
    id: 'edgeIgnite',
    level: 'arena',
    len: 0.92,
    trim: 0.5,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.05);
      const s = synthFor(ctx, out, 'edgeIgnite', p.variation);
      const vol = 0.85;

      // Line of oil and fire catching around the closing arena perimeter
      s.driven(2.6, 0.82, (d) => {
        d.thump(118 * vp, 42 * vp, 0.38, vol * 0.88, 0, 0.09);
        d.burst(0.75, vol * 0.82, 'lowpass', 920 * vp, 240 * vp, 0.9, 0.01, 0.14);
      });
      s.whoosh(0.68, vol * 0.78, 280 * vp, 1650 * vp, 1.2, 0.02, 0.32);
    },
  },

  edgeFire: {
    id: 'edgeFire',
    level: 'motion',
    len: 1.15,
    trim: -1.0,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.05);
      const s = synthFor(ctx, out, 'edgeFire', p.variation);
      const vol = 0.76;

      // Steady burning fire curtain along the closing line
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3600;
      lp.connect(out);
      const fs = new Synth(ctx, lp, s.rand, s.start);
      fs.burst(1.06, vol * 0.78, 'bandpass', 210 * vp, 175 * vp, 1.2, 0, 0.18);
      fs.burst(1.04, vol * 0.56, 'bandpass', 620 * vp, 540 * vp, 1.6, 0.02, 0.2);
      fs.burst(0.98, vol * 0.28, 'bandpass', 1280 * vp, 1080 * vp, 2.0, 0.04, 0.22);
    },
  },

  twoLeft: {
    id: 'twoLeft',
    level: 'signal',
    len: 1.35,
    paint(ctx, out, p) {
      const vp = shuffledVarPitch(p.variation, 0.025);
      const s = synthFor(ctx, out, 'twoLeft', p.variation);
      const vol = 0.84;

      // Tense low war-drum pulse + single solemn bronze horn note as the crowd hushes
      s.driven(2.2, 0.8, (d) => {
        d.thump(118 * vp, 42 * vp, 0.46, vol * 0.95, 0, 0.08);
        d.burst(0.11, vol * 0.45, 'lowpass', 720, 140, 0.8, 0, 0.004);
      });
      s.mellowHorn(146.8 * vp, 143 * vp, 1.15, vol * 0.46, 0.06, 0.14);
    },
  },

  roundStart: {
    id: 'roundStart',
    level: 'signal',
    len: 1.45,
    paint(ctx, out, p) {
      const vp = varPitch(p.variation, 0.02);
      const s = synthFor(ctx, out, 'roundStart', p.variation);
      const vol = 0.84;

      // Double war drum + rising bronze cornu fifth
      s.thump(128 * vp, 46 * vp, 0.34, vol * 0.82, 0.1, 0.06);
      s.thump(134 * vp, 48 * vp, 0.42, vol * 0.95, 0.34, 0.07);
      s.horn(146.8 * vp, 146.8 * vp, 0.95, vol * 0.42, 0.34, 0.07);
      s.horn(220 * vp, 220 * vp, 0.92, vol * 0.32, 0.38, 0.08);
    },
  },

  roundOver: {
    id: 'roundOver',
    level: 'signal',
    len: 1.65,
    paint(ctx, out, p) {
      if (p.force < 0.5) {
        const win = p.force >= 0.5;
        const vp = shuffledVarPitch(p.variation, 0.02);
        const s = synthFor(ctx, out, `roundOver:${win ? 1 : 0}`, p.variation);
        const vol = 0.84;

        if (win) {
          // Triumphant Roman brass call + war drums
          s.thump(126 * vp, 46 * vp, 0.38, vol * 0.85, 0, 0.06);
          s.thump(132 * vp, 48 * vp, 0.48, vol * 0.95, 0.28, 0.07);
          s.mellowHorn(196 * vp, 196 * vp, 0.32, vol * 0.38, 0.02, 0.04);
          s.mellowHorn(293.7 * vp, 293.7 * vp, 1.25, vol * 0.44, 0.28, 0.06);
          s.mellowHorn(220 * vp, 220 * vp, 1.22, vol * 0.32, 0.3, 0.07);
        } else {
          // Mutual death: descending low horn
          s.thump(115 * vp, 40 * vp, 0.5, vol * 0.85, 0, 0.09);
          s.mellowHorn(164.8 * vp, 146.8 * vp, 0.52, vol * 0.4, 0.04, 0.06);
          s.mellowHorn(130.8 * vp, 118 * vp, 1.05, vol * 0.42, 0.44, 0.08);
        }
        return;
      }
      const win = p.force >= 0.5;
      const vp = varPitch(p.variation, 0.02);
      const s = synthFor(ctx, out, `roundOver:${win ? 1 : 0}`, p.variation);
      const vol = 0.84;

      if (win) {
        // Triumphant Roman brass call + war drums
        s.thump(126 * vp, 46 * vp, 0.38, vol * 0.85, 0, 0.06);
        s.thump(132 * vp, 48 * vp, 0.48, vol * 0.95, 0.28, 0.07);
        s.horn(196 * vp, 196 * vp, 0.32, vol * 0.38, 0.02, 0.04);
        s.horn(293.7 * vp, 293.7 * vp, 1.25, vol * 0.44, 0.28, 0.06);
        s.horn(220 * vp, 220 * vp, 1.22, vol * 0.32, 0.3, 0.07);
      } else {
        // Mutual death: descending low horn
        s.thump(115 * vp, 40 * vp, 0.5, vol * 0.85, 0, 0.09);
        s.horn(164.8 * vp, 146.8 * vp, 0.52, vol * 0.4, 0.04, 0.06);
        s.horn(130.8 * vp, 118 * vp, 1.05, vol * 0.42, 0.44, 0.08);
      }

    },
  },

  flightHum: {
    id: 'flightHum',
    level: 'flight',
    len: 0.9,
    trim: -1,
    dual: 'flightHum',
    paint(ctx, out, p) {
      const w = darkWeaponOf(p);
      const version = p.version ?? 'a';
      const vp = shuffledVarPitch(p.variation, 0.05);
      const s = synthFor(ctx, out, `flightHum:${p.weapon ?? 'sword'}:${version}`, p.variation);
      const len = 0.82;
      const vol = 0.78;
      const baseHz = w.flightFreq * vp;

      if (!w.flightPulse) {
        // Point-first spear: clean airy cutting rush without piercing bottle-rocket whistle
        if (version === 'a') {
          s.whoosh(len, vol * 0.85, baseHz * 0.85, baseHz * 1.22, 1.4, 0, 0.55, 1.45);
          s.whoosh(len, vol * 0.46, baseHz * 0.42, baseHz * 0.58, 1.0, 0.02, 0.52, 1.45);
        } else {
          s.whoosh(len, vol * 0.58, baseHz * 0.8, baseHz * 1.15, 2.1, 0, 0.55, 1.45);
          s.tone('sine', baseHz * 0.52, baseHz * 0.64, len, vol * 0.18, 0.02, { attack: 0.22 });
        }
        return;
      }

      // Turning weapon: 6 blade-passes over 0.82s (~3 turns/s * 2 blades per turn)
      const pulses = 6;
      const step = len / pulses;
      for (let i = 0; i < pulses; i++) {
        const at = i * step;
        const prox = 0.42 + 0.58 * Math.sin(((i + 0.5) / pulses) * Math.PI);
        if (version === 'a') {
          s.whoosh(step * 0.94, vol * prox, baseHz * 0.58, baseHz * 1.18, 1.4, at, 0.42, 1.45);
          s.burst(step * 0.82, vol * prox * 0.26, 'lowpass', baseHz * 0.6, baseHz * 0.32, 0.8, at, step * 0.3);
        } else {
          s.whoosh(step * 0.95, vol * prox * 0.58, baseHz * 0.72, baseHz * 1.15, 2.1, at, 0.45, 1.45);
          s.tone('triangle', baseHz * 0.44, baseHz * 0.5, step * 0.9, vol * prox * 0.22, at, {
            attack: step * 0.28,
            fm: [1.5, 0.1],
          });
        }
      }
    },
  },

  crowdMurmur: {
    id: 'crowdMurmur',
    level: 'crowdCue',
    len: 1.2,
    trim: -7,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const s = synthFor(ctx, out, `crowdMurmur:${version}`, p.variation);
      paintDistantCrowdBed(s, 1.12, 0.76, [210, 440, 780], 2.0, 0.68, 0.24, version);
    },
  },

  crowdHush: {
    id: 'crowdHush',
    level: 'crowdCue',
    len: 1.15,
    trim: -13,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const s = synthFor(ctx, out, `crowdHush:${version}`, p.variation);
      paintCrowdBed(s, 1.08, 0.65, [220, 480, 960], 2.8, 0.45, 0.28, version);
    },
  },

  crowdAngry: {
    id: 'crowdAngry',
    level: 'crowdCue',
    len: 1.35,
    trim: -3.5,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.045);
      const s = synthFor(ctx, out, `crowdAngry:${version}`, p.variation);
      // Restless, impatient booing/jeering crowd when the closing edge forces action
      paintCrowdBed(s, 1.28, 0.8, [330 * vp, 680 * vp, 1320 * vp, 2150 * vp], 2.5, 0.82, 0.16, version);
      s.vocal(128 * vp, 102 * vp, 0.95, 0.24, [520 * vp, 1040 * vp], 0.08);
    },
  },

  crowdRoar: {
    id: 'crowdRoar',
    level: 'crowdCue',
    len: 1.55,
    trim: -1,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.04);
      const s = synthFor(ctx, out, `crowdRoar:${version}`, p.variation);
      paintCrowdBed(s, 1.48, 0.85, [340 * vp, 740 * vp, 1480 * vp, 2650 * vp], 2.0, 1.05, 0.1, version);
      // Vocal stadium surge underneath
      s.vocal(145 * vp, 118 * vp, 1.15, 0.28, [640 * vp, 1320 * vp], 0.05);
    },
  },

  crowdGasp: {
    id: 'crowdGasp',
    level: 'crowdCue',
    len: 0.56,
    trim: -2.5,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.05);
      const s = synthFor(ctx, out, `crowdGasp:${version}`, p.variation);
      const shift = version === 'b' ? 1.18 : 0.96;
      // Collective sharp inhaled "AHH!" through band-limited vocal formants
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = version === 'b' ? 4200 : 3400;
      lp.connect(out);
      const gs = new Synth(ctx, lp, s.rand, s.start);
      gs.burst(0.38, 0.52, 'bandpass', 420 * shift * vp, 760 * shift * vp, 2.6, 0, 0.055);
      gs.burst(0.38, 0.7, 'bandpass', 700 * shift * vp, 1150 * shift * vp, 1.4, 0, 0.055);
    },
  },

  crowdWin: {
    id: 'crowdWin',
    level: 'crowdCue',
    len: 1.25,
    trim: -4.5,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.04);
      const s = synthFor(ctx, out, `crowdWin:${version}`, p.variation);
      // Short warm crowd swell answering a round-winning gesture without covering victory music
      paintCrowdBed(s, 1.18, 0.76, [330 * vp, 720 * vp, 1420 * vp], 2.2, 0.82, 0.14, version);
    },
  },

  crowdMatchWin: {
    id: 'crowdMatchWin',
    level: 'crowdCue',
    len: 1.9,
    trim: -2.5,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.035);
      const s = synthFor(ctx, out, `crowdMatchWin:${version}`, p.variation);
      // Larger, warmer match-end crowd swell that still leaves headroom for the victory music
      paintCrowdBed(s, 1.82, 0.84, [350 * vp, 780 * vp, 1520 * vp, 2380 * vp], 2.0, 0.88, 0.18, version);
    },
  },

  crowdCheer: {
    id: 'crowdCheer',
    level: 'crowdCue',
    len: 1.8,
    trim: -3.0,
    dual: 'crowd',
    paint(ctx, out, p) {
      const version = p.version ?? 'a';
      const vp = varPitch(p.variation, 0.04);
      const s = synthFor(ctx, out, `crowdCheer:${version}`, p.variation);
      paintCrowdBed(s, 1.72, 0.82, [360 * vp, 800 * vp, 1560 * vp, 2500 * vp], 2.0, 0.9, 0.16, version);
    },
  },
};

export const RECIPE_IDS = Object.keys(RECIPES) as RecipeId[];

export interface RenderedTake {
  buffer: AudioBuffer;
  metrics: SoundMetrics;
  gain: number;
}

/**
 * Render one variation of a pure recipe into an OfflineAudioContext, calibrate its loudness
 * to its level target, and softly limit its peak so it never exceeds -1.0 dBFS.
 */
export async function renderRecipe(
  id: RecipeId,
  params: RecipeParams,
  sampleRate = 48_000,
): Promise<RenderedTake> {
  const recipe = RECIPES[id];
  const level: LevelDef = LEVELS[recipe.level];
  const recipeLen = recipe.lenFor ? recipe.lenFor(params) : recipe.len;
  const len = Math.max(0.08, params.duration ? Math.max(recipeLen, params.duration + 0.08) : recipeLen);
  const frameCount = Math.ceil(len * sampleRate);
  const offline = new OfflineAudioContext(1, frameCount, sampleRate);

  const hp = offline.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = level.deep ? 32 : 65;

  const shaper = offline.createWaveShaper();
  shaper.curve = softCeilingCurve();
  shaper.oversample = '2x';

  hp.connect(shaper).connect(offline.destination);
  recipe.paint(offline, hp, params);

  const rendered = await offline.startRendering();
  const raw = rendered.getChannelData(0);
  const rawMetrics = measureBuffer(raw, sampleRate);

  const totalTrim = recipe.trimFor ? recipe.trimFor(params) : (recipe.trim ?? 0);
  const targetDb = level.db + totalTrim + (params.trimDb ?? 0);
  const wantedGain = rawMetrics.peak > 1e-6
    ? Math.min(
      10 ** ((targetDb - rawMetrics.loudnessDb) / 20),
      10 ** ((targetDb + CREST_LIMIT_DB) / 20) / rawMetrics.peak,
      PEAK_CEILING / rawMetrics.peak,
    )
    : 0;

  const trimLen = Math.max(1, Math.min(raw.length, rawMetrics.endSample + Math.round(sampleRate * 0.005)));
  const scaled = new Float32Array(trimLen);
  for (let i = 0; i < trimLen; i++) {
    const v = raw[i]! * wantedGain;
    scaled[i] = Math.max(-PEAK_CEILING, Math.min(PEAK_CEILING, v));
  }

  const outBuf = offline.createBuffer(1, trimLen, sampleRate);
  outBuf.copyToChannel(scaled, 0);
  // Whoever listens to a whole round in a test knows what it was
  Object.assign(outBuf, { of: id });
  const metrics = measureBuffer(scaled, sampleRate);
  return { buffer: outBuf, metrics, gain: 1 };
}
