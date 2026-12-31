/** Notes on their way to whoever listens. Each stays in this browser until the other side has said yes, and is sent again by itself. */
import type { Heard } from './heard';

export interface About {
  sound: { slot: string; take: string; words: string; /** null: it was only chosen, not heard */ at: string | null };
  before: { slot: string; take: string; at: string }[];
  chosen: Record<string, string>;
  holds: { left: string; right: string };
  events: { at: string; text: string }[];
  version: string;
  packs: Record<string, string>;
  device: { by: string; screen: string; touch: boolean; browser: string };
}
export interface Note {
  /** Made here, so that a note that is sent twice arrives once */
  id: string;
  game: string;
  at: string;
  kind: 'thumb' | 'mark' | 'voice' | 'text';
  /** Of a thumb up or down, of a mark super, fine, no, or none */
  mark?: string;
  text?: string;
  /** What was said comes from somewhere else, from a phone */
  apart?: boolean;
  about: About;
}
export interface Voice { type: string; data: ArrayBuffer }
export interface Waiting { id: string; note: Note; voice?: Voice }
/** Where they wait */
export interface Shelf { all(): Promise<Waiting[]>; put(one: Waiting): Promise<void>; remove(id: string): Promise<void> }

/** full: nothing more fits in there. stranger: it does not know this browser any more. refused: it does not want one of them. */
export type Trouble = 'line' | 'full' | 'stranger' | 'refused';
export interface State { waiting: number; trouble: Trouble | null; /** Just now, at least one */ arrived: boolean }

/** What an id looks like, also one from a phone */
export const KNOWN = /^[0-9a-z]{6,12}-[0-9a-f]{16,32}$/;
export const when = (h: Heard): string => new Date(h.at).toISOString();
export function newId(): string {
  const chance = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${Date.now().toString(36)}-${chance}`;
}

const wants = <T>(request: IDBRequest<T>): Promise<T> => new Promise((done, failed) => { request.onsuccess = () => done(request.result); request.onerror = () => failed(request.error); });
/** Until the page is closed, for browsers that keep nothing */
export function memoryShelf(): Shelf {
  const all = new Map<string, Waiting>();
  return { all: async () => [...all.values()], put: async (one) => { all.set(one.id, one); }, remove: async (id) => { all.delete(id); } };
}
export async function openShelf(): Promise<Shelf> {
  try {
    const asked = indexedDB.open('morituri-notes', 1);
    asked.onupgradeneeded = () => { asked.result.createObjectStore('waiting', { keyPath: 'id' }); };
    const db = await wants(asked), memory = memoryShelf();
    /** It has only arrived there once all of it is done */
    const change = (does: (store: IDBObjectStore) => void): Promise<void> => new Promise((done, failed) => {
      const all = db.transaction('waiting', 'readwrite');
      all.oncomplete = () => done();
      all.onabort = all.onerror = () => failed(all.error);
      does(all.objectStore('waiting'));
    });
    return {
      all: async () => [...await wants(db.transaction('waiting').objectStore('waiting').getAll() as IDBRequest<Waiting[]>), ...await memory.all()],
      // No room left: better until the page is closed than not at all
      put: (one) => change((store) => store.put(one)).catch(() => memory.put(one)),
      remove: async (id) => { await memory.remove(id); await change((store) => store.delete(id)); },
    };
  } catch { return memoryShelf(); }
}

/** Seconds until it is tried again, longer each time. If the other side is full or does not know us, only now and then. */
const AGAIN = [2, 4, 8, 15, 30, 60], LATER = 60;
const PATIENCE = 30_000;

export class Post {
  private working = false;
  private more = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** These it does not want. They stay, for the next time the page is opened. */
  private readonly refused = new Set<string>();
  /** For each that has arrived */
  arrived: (one: Waiting) => void = () => {};

  constructor(private readonly shelf: Shelf, private readonly says: (state: State) => void, private readonly send: typeof fetch = (...all) => fetch(...all)) {}

  async add(note: Note, voice?: Voice): Promise<void> {
    await this.shelf.put({ id: note.id, note, ...(voice && { voice }) });
    this.tries = 0;
    await this.go();
  }
  /** Sends everything that waits */
  async go(): Promise<void> {
    if (this.working) { this.more = true; return; }
    this.working = true;
    clearTimeout(this.timer);
    let trouble: Trouble | null = null, arrived = false;
    try {
      do {
        this.more = false;
        for (const one of (await this.shelf.all()).filter((w) => !this.refused.has(w.id)).sort((a, b) => a.id.localeCompare(b.id))) {
          trouble = await this.one(one);
          if (trouble === 'refused') { this.refused.add(one.id); trouble = null; continue; }
          if (trouble) break;
          await this.shelf.remove(one.id);
          arrived = true;
          this.arrived(one);
        }
      } while (this.more && !trouble);
    } catch { trouble = 'line'; } finally { this.working = false; }
    const waiting = (await this.shelf.all().catch(() => [])).length;
    if (!trouble && this.refused.size) trouble = 'refused';
    if (!trouble) this.tries = 0;
    if (trouble && trouble !== 'refused') this.timer = setTimeout(() => void this.go(), 1000 * (trouble === 'line' ? AGAIN[Math.min(this.tries++, AGAIN.length - 1)]! : LATER));
    this.says({ waiting, trouble, arrived });
  }
  /** null: it has arrived */
  private async one({ id, note, voice }: Waiting): Promise<Trouble | null> {
    const first = await this.ask('/api/notes', 'application/json', JSON.stringify(note));
    if (first || !voice) return first;
    return this.ask(`/api/notes/${id}/voice`, voice.type, voice.data);
  }
  private async ask(address: string, type: string, body: string | ArrayBuffer): Promise<Trouble | null> {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), PATIENCE);
    try {
      const { ok, status } = await this.send(address, { method: 'POST', headers: { 'content-type': type }, body, signal: stop.signal });
      if (ok) return null;
      switch (status) {
        case 401: return 'stranger';
        case 507: return 'full';
        case 400: case 413: case 415: return 'refused';
        default: return 'line';
      }
    } catch { return 'line'; } finally { clearTimeout(timer); }
  }
}

/** Seconds after which somebody asks whether the voice has become text */
const ASKS = [1, 2, 3, 4, 5, 10, 15, 20];
/** What was understood. '': nothing. null: it takes too long, nobody knows yet. */
export async function understood(id: string, wait: (seconds: number) => Promise<void> = (s) => new Promise((done) => setTimeout(done, s * 1000))): Promise<string | null> {
  for (const seconds of ASKS) {
    await wait(seconds);
    try {
      const answer = await fetch(`/api/notes/${id}`, { cache: 'no-store' }), { state, text } = await answer.json() as { state?: string; text?: string };
      if (state === 'failed') return '';
      if (state === 'text') return typeof text === 'string' ? text.trim() : '';
    } catch { /* the next time */ }
  }
  return null;
}
