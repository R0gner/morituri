/** What makes each arena its own place: light, sky, sand and banners. The walls themselves come out of the rules (solids.ts). */
import { Color, Vector3 } from 'three/webgpu';

type Rgb = readonly [number, number, number];
export interface Mood {
  /** From the ground to the sun. The lower, the longer the shadows. */
  sun: Vector3;
  light: Color; strong: number;
  /** The sky above, at the rim and what the sand gives back, and how much all of it lights */
  top: Rgb; rim: Rgb; low: Rgb; soft: number;
  sand: Color;
  /** How much blood of the days before is in the sand */
  old: number;
  cloth: Color;
}

/** `round`: where on the screen it comes from, clockwise from the right. `high`: degrees above the ground. */
function sun(round: number, high: number): Vector3 {
  const a = (round * Math.PI) / 180, h = (high * Math.PI) / 180;
  return new Vector3(Math.cos(a) * Math.cos(h), Math.sin(h), Math.sin(a) * Math.cos(h));
}
const EVENING: Mood = {
  sun: sun(210, 34), light: new Color('#ffc58a'), strong: 5.2, top: [0.62, 0.78, 1.15], rim: [1.5, 0.82, 0.42], low: [0.3, 0.19, 0.1], soft: 0.62,
  sand: new Color(1, 1, 1), old: 5, cloth: new Color('#8e1f16'),
};
const MOODS: Readonly<Record<string, Mood>> = {
  sands: EVENING,
  // A clear afternoon, sun from the upper right
  gates: { ...EVENING, sun: sun(322, 40), light: new Color('#ffd7a6'), strong: 4.9, sand: new Color(0.97, 0.95, 0.9), cloth: new Color('#c08a1e') },
  // The sun is nearly down: the columns throw their shadows through half the arena
  columns: { ...EVENING, sun: sun(196, 23), light: new Color('#ffae74'), strong: 6.2, top: [0.62, 0.6, 1.05], rim: [1.7, 0.8, 0.42], sand: new Color(0.96, 0.92, 0.86), cloth: new Color('#5b2a6e') },
  // After sunset, only a last light, and fire
  passage: { ...EVENING, sun: sun(158, 36), light: new Color('#b9b4e6'), strong: 2.9, top: [0.5, 0.62, 1.2], rim: [1.1, 0.6, 0.62], low: [0.2, 0.15, 0.14], soft: 0.78, sand: new Color(0.88, 0.87, 0.95), cloth: new Color('#1f3f7a') },
  // Dark sand that has drunk much
  pit: { ...EVENING, sun: sun(236, 47), light: new Color('#ffc69a'), strong: 4.9, sand: new Color(0.83, 0.68, 0.58), old: 26, cloth: new Color('#1b1512') },
  // Morning, cool and pale
  cross: { ...EVENING, sun: sun(338, 31), light: new Color('#ffe6c4'), strong: 4.6, top: [0.7, 0.9, 1.25], rim: [1.1, 0.95, 0.8], soft: 0.68, sand: new Color(0.96, 0.98, 0.97), cloth: new Color('#2c6b4a') },
};
export const moodOf = (id: string): Mood => MOODS[id] ?? EVENING;
