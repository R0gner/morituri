/** What a match needs to go on after the page was loaded again, because the picture did not come back on the old one. */
import type { Match, Person } from './sim';

export interface Kept {
  /** Who sits where (people.ts) */
  roster: unknown;
  /** null: they were in the menu. With a winner: at the end. */
  match: Match | null;
  /** Who plays the next round, and everybody who was in this match */
  people: Person[];
  known: Person[];
  deeds: unknown;
  /** The lobby knows the result already */
  told: boolean;
}
const STORED = 'morituri-kept', LOADED = 'morituri-loaded-again';
/** Seconds: what is older belongs to another evening. And only once within so many, or it would go on for ever. */
const OLD = 120, AGAIN = 600;

/** Loads the page again. false: that has just been tried, or nothing can be kept here. */
export function loadAgain(kept: Kept): boolean {
  const now = Date.now();
  try {
    if (now - Number(sessionStorage.getItem(LOADED) ?? 0) < AGAIN * 1000) return false;
    sessionStorage.setItem(STORED, JSON.stringify({ at: now, kept }));
    sessionStorage.setItem(LOADED, String(now));
  } catch { return false; }
  location.reload();
  return true;
}
const LOST = 'morituri-picture-lost';
/** Hours: a device that has lost the picture draws in another way for the rest of the day, also after midnight */
const CAREFUL = 12;
export function pictureLost(way: string): void { try { localStorage.setItem(LOST, JSON.stringify({ at: Date.now(), way })); } catch { /* then only until this page is gone */ } }
/** The word that was given to pictureLost() */
export function lostToday(): string | null {
  try {
    const { at, way } = JSON.parse(localStorage.getItem(LOST) ?? '{}') as { at?: number; way?: string };
    return at && Date.now() - at < CAREFUL * 3600_000 ? way ?? null : null;
  } catch { return null; }
}

/** Once, by the next page */
export function takeKept(): Kept | null {
  try {
    const { at, kept } = JSON.parse(sessionStorage.getItem(STORED) ?? '{}') as { at?: number; kept?: Kept };
    sessionStorage.removeItem(STORED);
    return kept && Date.now() - at! < OLD * 1000 ? kept : null;
  } catch { return null; }
}
