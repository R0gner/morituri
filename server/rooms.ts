/** All rooms of the server, one for each visit of the lobby and those with a code, and the one clock for them. */
import { randomInt } from 'node:crypto';
import { CODE_LENGTH, CODE_LETTERS } from '../src/net/codes';
import type { Hi, No, ToServer } from '../src/net/messages';
import { Room, type Device } from '../src/net/room';
import { freeColor, withBots } from '../src/people';
import { Tries } from './tries';

const TICK = 1000 / 60;
/** The computer was busy for longer than so many ticks: then the time is lost, instead of making it worse */
const CATCH_UP = 30;
/** Nobody is there: the room waits so long for them, in milliseconds */
const KEEP = 120_000;

/** Rooms that people behind one address have opened. A whole household or a class share one. */
const MOST_PER_ADDRESS = 6;
/** Nobody has touched a page in a room with a code for so long, in milliseconds */
const QUIET = 30 * 60_000;
const TIDY = 60_000;

export interface RoomsOptions { version: string; most: number; /** Of these with a code, so that there is always room for the lobby */ mostOpen: number; now(): number }
/** address: null if it is not known */
export interface Visitor extends Device { address: string | null }
/** code: null for the visit of a lobby. quietFor: milliseconds since somebody did something. */
interface Kept { id: string; code: string | null; room: Room; emptyFor: number; quietFor: number; address: string | null }

export class Rooms {
  private readonly rooms = new Map<string, Kept>();
  private readonly where = new Map<Device, Kept>();
  private readonly tries = new Tries();
  private due = 0;
  private tidied = 0;

  constructor(private readonly options: RoomsOptions) {}

  get count(): number { return this.rooms.size; }
  /** So many people are in the middle of a match */
  get playing(): number { return Array.from(this.rooms.values()).reduce((sum, { room }) => sum + room.playing, 0); }
  /** A room has taken this device in */
  has(device: Device): boolean { return !!this.where.get(device)?.room.has(device); }

  /** false: none of our pages does that. One page is in one room for as long as it is open. */
  receive(device: Visitor, message: ToServer): boolean {
    const old = this.where.get(device);
    if (message.t !== 'hi') {
      if (old && (message.t === 'here' || message.t === 'go')) old.quietFor = 0;
      if (old && message.t !== 'here') this.safely(old, () => old.room.receive(device, message));
      return true;
    }
    // Whoever has opened a room may not know its code yet
    if (old && old.id !== nameOf(message) && !('code' in message && !message.code && old.code)) return false;
    if (message.version !== this.options.version) { device.send({ t: 'no', why: 'version' }); return true; }
    const kept = old ?? this.find(device, message);
    if (typeof kept === 'string') { device.send({ t: 'no', why: kept }); return true; }
    this.where.set(device, kept);
    this.safely(kept, () => kept.room.receive(device, message));
    if (!kept.room.has(device)) this.where.delete(device);
    if (!old && kept.code && kept.room.has(device)) device.send({ t: 'code', code: kept.code });
    this.tidy(kept);
    return true;
  }
  close(device: Device): void {
    this.tries.forget(device);
    const kept = this.where.get(device);
    if (!kept) return;
    this.where.delete(device);
    this.safely(kept, () => kept.room.close(device));
    this.tidy(kept);
  }
  /** All ticks that are due. Returns the milliseconds until the next one, null: there is nothing to do. */
  pass(): number | null {
    const now = this.options.now();
    if (now - this.tidied > TIDY) { this.tidied = now; this.tries.tidy(now); }
    if (!this.rooms.size) { this.due = 0; return null; }
    if (!this.due || now - this.due > CATCH_UP * TICK) this.due = now;
    for (; this.due <= now; this.due += TICK) {
      for (const kept of this.rooms.values()) {
        kept.emptyFor = kept.room.empty ? kept.emptyFor + TICK : 0;
        kept.quietFor += TICK;
        if (kept.emptyFor > KEEP) { this.rooms.delete(kept.id); continue; }
        if (kept.code && kept.quietFor > QUIET) { this.shut(kept, 'closed'); continue; }
        this.safely(kept, () => kept.room.step());
      }
    }
    return Math.max(0, this.due - now);
  }

  /** One broken room must not take the others with it. Its devices come back into a new one. */
  private safely(kept: Kept, what: () => void): void {
    try { what(); } catch (e) {
      console.error('A room is broken', e);
      this.shut(kept, 'broken');
    }
  }
  private shut(kept: Kept, why: No): void {
    this.rooms.delete(kept.id);
    for (const [device, its] of this.where) if (its === kept) { this.where.delete(device); device.send({ t: 'no', why }); }
  }
  /** Nobody comes back to a room in which nobody ever sat */
  private tidy(kept: Kept): void { if (kept.room.empty && !kept.room.used) this.rooms.delete(kept.id); }
  private find(device: Visitor, hi: Hi): Kept | No {
    const there = this.rooms.get(nameOf(hi));
    if (!('code' in hi)) return there ?? this.open(nameOf(hi), null, device) ?? 'full';
    if (!hi.code) return this.openNew(device) ?? 'full';
    const who = device.address ?? device, now = this.options.now();
    if (this.tries.tooMany(who, now)) return 'tries';
    if (there) return there;
    this.tries.add(who, hi.code, now);
    return hi.again ? this.open(nameOf(hi), hi.code, device) ?? 'full' : 'unknown';
  }
  private openNew(device: Visitor): Kept | null {
    for (;;) {
      const code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]!).join('');
      if (!this.rooms.has(nameOf({ code }))) return this.open(nameOf({ code }), code, device);
    }
  }
  /** null: there is no room for another one */
  private open(id: string, code: string | null, { address }: Visitor): Kept | null {
    if (code && Array.from(this.rooms.values()).filter((k) => k.code).length >= this.options.mostOpen) return null;
    const same = address === null ? [] : Array.from(this.rooms.values()).filter((k) => k.address === address);
    if (same.length >= MOST_PER_ADDRESS) {
      // The one that nobody has been in for the longest time
      const left = same.reduce((a, b) => (b.emptyFor > a.emptyFor ? b : a));
      if (!left.room.empty) return null;
      this.rooms.delete(left.id);
    }
    if (this.rooms.size >= this.options.most) return null;
    const kept: Kept = { id, code, address, emptyFor: 0, quietFor: 0, room: new Room({
      version: this.options.version,
      seed: () => 1 + Math.floor(Math.random() * 0x7fffffff),
      fill: withBots,
      color: freeColor,
    }) };
    this.rooms.set(id, kept);
    return kept;
  }
}
/** The two kinds never get in each other's way: nobody reaches a room with a code by calling it a visit */
const nameOf = (to: { room: string } | { code: string }): string => ('code' in to ? `code ${to.code}` : `visit ${to.room}`);
