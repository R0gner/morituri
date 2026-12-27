/** Written by the menus, read for every picture. */
export type MusicKind = 'own' | 'library';
export const musicSettings: { /** 0 to 1 */ volume: number; /** Composed by code, or pieces from a free library */ kind: MusicKind } = { volume: 0.5, kind: 'own' };
