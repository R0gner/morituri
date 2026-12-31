/** Small finished sounds made up for tests: tones and noise, as WAV, so that nobody needs a codec. */
import { clipOf, pack, writeWav, type Entry } from '../../../tools/recorded.mjs';

const RATE = 24_000;
export function made(entry: Entry, seconds: number, hz: number): ReturnType<typeof clipOf> {
  const data = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => Math.sin((2 * Math.PI * hz * i) / RATE) * 0.4 * Math.min(1, i / 48));
  return clipOf(entry, writeWav({ rate: RATE, parts: [data] }), null);
}
const crowd = (slot: string, seconds: number, ...takes: string[]): ReturnType<typeof made>[] => takes.map((take, i) => made({ slot, take }, seconds + i * 0.1, 220 + i * 30));
export const FIGHT = [
  ...crowd('killCheer', 0.8, '1', '2', '3'), ...crowd('killLayer', 0.3, 'shout1', 'shield1', 'drum1'), ...crowd('winCheer', 2, '1', '2'),
  ...['1', '2'].flatMap((pair, i) => (['calm', 'excited'] as const).map((mood) => made({ slot: 'crowdBed', take: `${pair}_${mood}`, pair, mood }, 1.1 + i * 0.1, mood === 'calm' ? 220 : 400))),
];
export const RING = [
  ...['A', 'B', 'K'].map((take, i) => made({ slot: 'blow', take, hitAt: 0.1 }, 0.4, 300 + i * 50)),
  ...['A', 'H'].map((take, i) => made({ slot: 'metalWood', take, hitAt: 0.01 }, 0.3, 500 + i * 50)),
];
export const packs = (): { fight: Buffer; ring: Buffer } => ({ fight: pack(FIGHT), ring: pack(RING) });
