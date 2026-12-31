/**
 * Physical acoustic descriptions of arena materials and every weapon.
 * Iron rings with inharmonic partials that die at different speeds, wood is short and dull,
 * bronze is warm and long, flesh is filtered noise with a low thump, sand is short bright noise.
 */
import type { WeaponKind } from '../sim';

export type Material = 'iron' | 'wood' | 'bronze' | 'stone' | 'flesh' | 'sand';

export interface MaterialProps {
  /** Inharmonic partial ratios; empty for non-ringing materials. */
  partials: readonly number[];
  /** Higher values make upper partials decay faster than the fundamental. */
  decaySlope: number;
  /** Relative ring duration multiplier (0 = no metallic sustain). */
  sustain: number;
  /** Resonant mode frequencies for non-ringing bodies (wood/stone). */
  bodyModes: readonly number[];
  /** Filter Q for body noise excitation. */
  noiseQ: number;
  /** High-frequency brightness scaling (0.5 = dark, 1.5 = bright). */
  brightness: number;
}

export const MATERIALS: Readonly<Record<Material, MaterialProps>> = {
  iron: {
    partials: [1, 2.76, 5.4, 8.93],
    decaySlope: 0.95,
    sustain: 1.0,
    bodyModes: [920, 2140, 3850],
    noiseQ: 5.5,
    brightness: 1.25,
  },
  bronze: {
    partials: [1, 1.48, 2.13, 2.86, 3.74],
    decaySlope: 0.52,
    sustain: 1.55,
    bodyModes: [540, 1180, 2120],
    noiseQ: 4.5,
    brightness: 0.92,
  },
  wood: {
    partials: [],
    decaySlope: 1.4,
    sustain: 0,
    bodyModes: [240, 520, 1080, 1780],
    noiseQ: 7.5,
    brightness: 0.7,
  },
  stone: {
    partials: [1, 1.83, 3.17],
    decaySlope: 1.8,
    sustain: 0.22,
    bodyModes: [680, 1520, 2860],
    noiseQ: 6.0,
    brightness: 1.05,
  },
  flesh: {
    partials: [],
    decaySlope: 1.6,
    sustain: 0,
    bodyModes: [130, 310, 680],
    noiseQ: 2.2,
    brightness: 0.55,
  },
  sand: {
    partials: [],
    decaySlope: 1.2,
    sustain: 0,
    bodyModes: [1400, 2900, 4800],
    noiseQ: 1.4,
    brightness: 1.35,
  },
};

/** Darker material voicing used by the reworked single sounds. */
export const DARK_MATERIALS: Readonly<Record<Material, MaterialProps>> = {
  iron: {
    partials: [1, 2.32, 3.87, 5.64],
    decaySlope: 1.55,
    sustain: 0.62,
    bodyModes: [780, 1740, 3100],
    noiseQ: 3.8,
    brightness: 1.15,
  },
  bronze: {
    partials: [1, 1.48, 2.13, 2.86, 3.74],
    decaySlope: 1.05,
    sustain: 1.05,
    bodyModes: [420, 920, 1680],
    noiseQ: 3.6,
    brightness: 0.78,
  },
  wood: {
    partials: [],
    decaySlope: 1.6,
    sustain: 0,
    bodyModes: [175, 385, 790, 1340],
    noiseQ: 5.2,
    brightness: 0.62,
  },
  stone: {
    partials: [1, 1.83, 3.17],
    decaySlope: 2.1,
    sustain: 0.16,
    bodyModes: [580, 1320, 2450],
    noiseQ: 4.8,
    brightness: 0.95,
  },
  flesh: {
    partials: [],
    decaySlope: 1.7,
    sustain: 0,
    bodyModes: [115, 270, 560],
    noiseQ: 1.8,
    brightness: 0.48,
  },
  sand: {
    partials: [],
    decaySlope: 1.3,
    sustain: 0,
    bodyModes: [920, 1950, 3400],
    noiseQ: 1.1,
    brightness: 1.1,
  },
};

export type StrikeWeapon = WeaponKind | 'fist';

export interface WeaponAudio {
  material: Material;
  secondary: Material;
  /** Perceived mass from 0.15 (bare fist) to 1.0 (greatsword / halberd / large shield). */
  weight: number;
  /** Primary modal frequency in Hz. */
  fundamental: number;
  /** Air-cut sweep [startHz, endHz] during a swing. */
  swingFreq: readonly [number, number];
  /** Duration of the swing whoosh in seconds. */
  swingLen: number;
  /** Filter Q of the swing air cut (high = hissing spear, low = broad heavy sweep). */
  swingQ: number;
  /** Metallic ring length in seconds when struck or clashed. */
  ringLen: number;
  /** Base frequency of the weapon humming/whistling through the air. */
  flightFreq: number;
  /** True when the weapon spins in flight and pulses rhythmically; false for point-first spears. */
  flightPulse: boolean;
  /** True when the weapon has a cutting/piercing lethal edge. */
  blade: boolean;
}

export const WEAPON_AUDIO: Readonly<Record<StrikeWeapon, WeaponAudio>> = {
  fist: {
    material: 'flesh',
    secondary: 'flesh',
    weight: 0.16,
    fundamental: 165,
    swingFreq: [460, 1080],
    swingLen: 0.13,
    swingQ: 1.5,
    ringLen: 0.05,
    flightFreq: 320,
    flightPulse: false,
    blade: false,
  },
  sword: {
    material: 'iron',
    secondary: 'bronze',
    weight: 0.42,
    fundamental: 1420,
    swingFreq: [1350, 3300],
    swingLen: 0.18,
    swingQ: 2.4,
    ringLen: 0.34,
    flightFreq: 980,
    flightPulse: true,
    blade: true,
  },
  spear: {
    material: 'iron',
    secondary: 'wood',
    weight: 0.44,
    fundamental: 1120,
    swingFreq: [2400, 5400],
    swingLen: 0.19,
    swingQ: 3.6,
    ringLen: 0.24,
    flightFreq: 1680,
    flightPulse: false,
    blade: true,
  },
  axe: {
    material: 'iron',
    secondary: 'wood',
    weight: 0.62,
    fundamental: 720,
    swingFreq: [440, 1280],
    swingLen: 0.24,
    swingQ: 1.8,
    ringLen: 0.29,
    flightFreq: 560,
    flightPulse: true,
    blade: true,
  },
  roundShield: {
    material: 'bronze',
    secondary: 'wood',
    weight: 0.58,
    fundamental: 460,
    swingFreq: [310, 740],
    swingLen: 0.21,
    swingQ: 1.4,
    ringLen: 0.52,
    flightFreq: 420,
    flightPulse: true,
    blade: false,
  },
  largeShield: {
    material: 'wood',
    secondary: 'iron',
    weight: 0.9,
    fundamental: 230,
    swingFreq: [170, 410],
    swingLen: 0.29,
    swingQ: 1.2,
    ringLen: 0.26,
    flightFreq: 270,
    flightPulse: true,
    blade: false,
  },
  greatsword: {
    material: 'iron',
    secondary: 'iron',
    weight: 0.96,
    fundamental: 360,
    swingFreq: [155, 520],
    swingLen: 0.42,
    swingQ: 1.4,
    ringLen: 0.62,
    flightFreq: 340,
    flightPulse: true,
    blade: true,
  },
  halberd: {
    material: 'iron',
    secondary: 'wood',
    weight: 1.0,
    fundamental: 295,
    swingFreq: [125, 420],
    swingLen: 0.4,
    swingQ: 1.35,
    ringLen: 0.54,
    flightFreq: 290,
    flightPulse: true,
    blade: true,
  },
  longSpear: {
    material: 'iron',
    secondary: 'wood',
    weight: 0.74,
    fundamental: 810,
    swingFreq: [1750, 4200],
    swingLen: 0.29,
    swingQ: 3.1,
    ringLen: 0.3,
    flightFreq: 1220,
    flightPulse: false,
    blade: true,
  },
  stone: {
    material: 'stone',
    secondary: 'stone',
    weight: 0.48,
    fundamental: 860,
    swingFreq: [820, 1850],
    swingLen: 0.16,
    swingQ: 1.9,
    ringLen: 0.1,
    flightFreq: 690,
    flightPulse: true,
    blade: false,
  },
};

/** Lower, shorter weapon voicing used by the reworked single sounds. */
export const DARK_WEAPON_AUDIO: Readonly<Record<StrikeWeapon, WeaponAudio>> = {
  fist: WEAPON_AUDIO.fist,
  sword: {
    ...WEAPON_AUDIO.sword,
    fundamental: 1120,
    swingFreq: [960, 2350],
    swingLen: 0.17,
    swingQ: 2.2,
    ringLen: 0.24,
    flightFreq: 760,
  },
  spear: {
    ...WEAPON_AUDIO.spear,
    fundamental: 940,
    swingFreq: [1650, 3600],
    swingLen: 0.18,
    swingQ: 3.4,
    ringLen: 0.19,
    flightFreq: 1280,
  },
  axe: {
    ...WEAPON_AUDIO.axe,
    fundamental: 640,
    swingFreq: [380, 1080],
    swingLen: 0.23,
    swingQ: 1.7,
    ringLen: 0.22,
    flightFreq: 490,
  },
  roundShield: {
    ...WEAPON_AUDIO.roundShield,
    fundamental: 340,
    swingFreq: [280, 660],
    ringLen: 0.36,
    flightFreq: 380,
  },
  largeShield: {
    ...WEAPON_AUDIO.largeShield,
    fundamental: 210,
    swingFreq: [165, 390],
    ringLen: 0.2,
    flightFreq: 250,
  },
  greatsword: {
    ...WEAPON_AUDIO.greatsword,
    fundamental: 330,
    swingFreq: [150, 480],
    swingLen: 0.41,
    swingQ: 1.35,
    ringLen: 0.42,
    flightFreq: 310,
  },
  halberd: {
    ...WEAPON_AUDIO.halberd,
    fundamental: 275,
    swingFreq: [120, 390],
    swingLen: 0.39,
    swingQ: 1.3,
    ringLen: 0.36,
    flightFreq: 265,
  },
  longSpear: {
    ...WEAPON_AUDIO.longSpear,
    fundamental: 720,
    swingFreq: [1250, 2900],
    swingLen: 0.28,
    swingQ: 3.0,
    ringLen: 0.22,
    flightFreq: 980,
  },
  stone: {
    ...WEAPON_AUDIO.stone,
    fundamental: 740,
    swingFreq: [560, 1320],
    swingLen: 0.15,
    swingQ: 1.6,
    ringLen: 0.08,
    flightFreq: 560,
  },
};

export interface MaterialPair {
  /** Acoustic character of the collision between two materials. */
  kind: 'ironIron' | 'ironBronze' | 'ironWood' | 'bronzeWood' | 'woodWood' | 'stoneHit';
  ringMix: number;
  woodMix: number;
  ringMaterial: Material;
  brightness: number;
}

const PAIR_TABLE: Readonly<Record<string, MaterialPair>> = {
  'iron:iron': { kind: 'ironIron', ringMix: 1.0, woodMix: 0.08, ringMaterial: 'iron', brightness: 1.3 },
  'bronze:iron': { kind: 'ironBronze', ringMix: 1.0, woodMix: 0.18, ringMaterial: 'bronze', brightness: 1.05 },
  'iron:wood': { kind: 'ironWood', ringMix: 0.48, woodMix: 0.95, ringMaterial: 'iron', brightness: 0.85 },
  'bronze:bronze': { kind: 'ironBronze', ringMix: 1.0, woodMix: 0.1, ringMaterial: 'bronze', brightness: 0.95 },
  'bronze:wood': { kind: 'bronzeWood', ringMix: 0.55, woodMix: 0.9, ringMaterial: 'bronze', brightness: 0.78 },
  'wood:wood': { kind: 'woodWood', ringMix: 0.0, woodMix: 1.0, ringMaterial: 'wood', brightness: 0.65 },
  'iron:stone': { kind: 'stoneHit', ringMix: 0.65, woodMix: 0.35, ringMaterial: 'iron', brightness: 1.2 },
  'bronze:stone': { kind: 'stoneHit', ringMix: 0.7, woodMix: 0.3, ringMaterial: 'bronze', brightness: 1.0 },
  'stone:wood': { kind: 'stoneHit', ringMix: 0.15, woodMix: 0.85, ringMaterial: 'stone', brightness: 0.85 },
  'stone:stone': { kind: 'stoneHit', ringMix: 0.25, woodMix: 0.4, ringMaterial: 'stone', brightness: 1.15 },
};

const DEFAULT_PAIR: MaterialPair = {
  kind: 'ironWood',
  ringMix: 0.45,
  woodMix: 0.75,
  ringMaterial: 'iron',
  brightness: 0.9,
};

/** Symmetric lookup for how two colliding materials sound together. */
export function materialPair(a: Material, b: Material): MaterialPair {
  const key = a <= b ? `${a}:${b}` : `${b}:${a}`;
  return PAIR_TABLE[key] ?? DEFAULT_PAIR;
}

const DARK_PAIR_TABLE: Readonly<Record<string, MaterialPair>> = {
  'iron:iron': { kind: 'ironIron', ringMix: 1.0, woodMix: 0.08, ringMaterial: 'iron', brightness: 1.2 },
  'bronze:iron': { kind: 'ironBronze', ringMix: 0.95, woodMix: 0.24, ringMaterial: 'bronze', brightness: 0.92 },
  'iron:wood': { kind: 'ironWood', ringMix: 0.18, woodMix: 1.0, ringMaterial: 'iron', brightness: 0.72 },
  'bronze:bronze': { kind: 'ironBronze', ringMix: 0.95, woodMix: 0.14, ringMaterial: 'bronze', brightness: 0.85 },
  'bronze:wood': { kind: 'bronzeWood', ringMix: 0.22, woodMix: 1.0, ringMaterial: 'bronze', brightness: 0.68 },
  'wood:wood': { kind: 'woodWood', ringMix: 0.0, woodMix: 1.0, ringMaterial: 'wood', brightness: 0.6 },
  'iron:stone': { kind: 'stoneHit', ringMix: 0.42, woodMix: 0.4, ringMaterial: 'iron', brightness: 1.05 },
  'bronze:stone': { kind: 'stoneHit', ringMix: 0.45, woodMix: 0.35, ringMaterial: 'bronze', brightness: 0.88 },
  'stone:wood': { kind: 'stoneHit', ringMix: 0.1, woodMix: 0.9, ringMaterial: 'stone', brightness: 0.78 },
  'stone:stone': { kind: 'stoneHit', ringMix: 0.18, woodMix: 0.45, ringMaterial: 'stone', brightness: 1.0 },
};

/** Darker material pairing used by the reworked single sounds. */
export function darkMaterialPair(a: Material, b: Material): MaterialPair {
  const key = a <= b ? `${a}:${b}` : `${b}:${a}`;
  return DARK_PAIR_TABLE[key] ?? DEFAULT_PAIR;
}
