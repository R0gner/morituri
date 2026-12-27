/**
 * Runtime sound settings and A/B design variant switches.
 * Menus mutate `soundSettings` directly; the sound engine reads it every frame.
 */

export const soundSettings = {
  master: 1,
  sounds: 1,
  crowd: 1,
};

export type SoundVariant = 'a' | 'b';

/** Sounds that have two distinct artistic interpretations selectable in #lab. */
export type DualSoundId =
  | 'clash'
  | 'blockPerfect'
  | 'hitKill'
  | 'flightHum'
  | 'crowd'
  | 'edge';

export const DUAL_SOUND_IDS: readonly DualSoundId[] = [
  'clash',
  'blockPerfect',
  'hitKill',
  'flightHum',
  'crowd',
  'edge',
];

export const soundVariants: Record<DualSoundId, SoundVariant> = {
  clash: 'a',
  blockPerfect: 'a',
  hitKill: 'a',
  flightHum: 'a',
  crowd: 'a',
  edge: 'a',
};
