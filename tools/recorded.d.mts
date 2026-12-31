export interface Sound { rate: number; parts: Float32Array[] }
export interface Entry { slot: string; take: string | number; hitAt?: number; world?: string; words?: string; pair?: string | number; excited?: boolean }
export interface Packed { clip: Record<string, unknown> & { slot: string; take: string; size: number; from: number; length: number; db: number }; data: Buffer }
export function readWav(data: Buffer): Sound;
export function writeWav(sound: Sound): Buffer;
export function clipOf(entry: Entry, wav: Buffer, encode?: ((wav: Buffer, rate: number) => Buffer) | null): Packed;
export function pack(clips: readonly Packed[]): Buffer;
export function wrongWith(folder?: string): string[];
