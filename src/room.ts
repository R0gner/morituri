/** A room online without a lobby: its code, and who of this device sits in it. Kept for as long as the tab is open, so that everybody has their place again after the page was loaded anew. */
import type { Into } from 'couchgames-sdk/net';
import type { Table } from './line';
import { isCode } from './net/codes';
import type { Seat } from './net/messages';
import type { PageRoster } from './people';

const STORED = 'morituri-room';
interface Kept { code: string; keys: Record<string, string>; people: unknown }

const secret = (): string => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

function load(code: string): Kept | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORED) ?? 'null') as Kept | null;
    return kept && kept.code === code && typeof kept.keys === 'object' && kept.people ? kept : null;
  } catch { return null; }
}

export class RoomTable implements Table {
  /** Whoever has the key has the place. Nobody else ever sees it. */
  private readonly keys: Record<string, string> = {};
  /** We have been in there */
  private been = false;

  /** code: '' for a new room. changed: the code is known now. */
  constructor(private readonly roster: PageRoster, public code: string, private readonly changed: () => void) {
    const kept = code ? load(code) : null;
    if (kept) {
      Object.assign(this.keys, kept.keys);
      if (!roster.people().length) roster.back(kept.people);
      this.been = true;
    }
    roster.apart(true);
  }
  into(): Into { return this.code ? { code: this.code, again: this.been } : { create: true }; }
  seats(): Seat[] {
    const seats = this.roster.people().map(({ id, name, color }): Seat => ({ id, name, color, key: this.keys[id] ??= secret(), ...(this.roster.ready.has(id) && { ready: true }), ...(this.roster.gone(id) && { gone: true }) }));
    this.keep();
    return seats;
  }
  called(code: string): void {
    this.code = code;
    this.been = true;
    this.keep();
    // Whoever loads this page again is there again
    history.replaceState(null, '', linkTo(code));
    this.changed();
  }
  leave(): void {
    this.roster.apart(false);
    try { sessionStorage.removeItem(STORED); } catch { /* nothing was kept */ }
    history.replaceState(null, '', location.href.split('#')[0]!);
  }
  private keep(): void {
    if (!isCode(this.code)) return;
    const kept: Kept = { code: this.code, keys: this.keys, people: this.roster.keep() };
    try { sessionStorage.setItem(STORED, JSON.stringify(kept)); } catch { /* then only until the page is loaded again */ }
  }
}
/** Behind the #, so that no server ever writes it down. ?draw=off of a test stays. */
export const linkTo = (code: string): string => `${location.href.split('#')[0]!}#room=${code}`;
