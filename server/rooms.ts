/** All rooms of the server, one for each visit of the lobby, and the one clock for them. */
import type { ToServer } from '../src/net/messages';
import { Room, type Device } from '../src/net/room';
import { freeColor, withBots } from '../src/people';

const TICK = 1000 / 60;
/** The computer was busy for longer than so many ticks: then the time is lost, instead of making it worse */
const CATCH_UP = 30;
/** Nobody is there: the room waits so long for them, in milliseconds */
const KEEP = 120_000;

/** Rooms that people behind one address have opened. A whole household or a class share one. */
const MOST_PER_ADDRESS = 6;

export interface RoomsOptions { version: string; most: number; now(): number }
/** address: null if it is not known */
export interface Visitor extends Device { address: string | null }
interface Kept { id: string; room: Room; emptyFor: number; address: string | null }

export class Rooms {
  private readonly rooms = new Map<string, Kept>();
  private readonly where = new Map<Device, Kept>();
  private due = 0;

  constructor(private readonly options: RoomsOptions) {}

  get count(): number { return this.rooms.size; }
  /** So many people are in the middle of a match */
  get playing(): number { return Array.from(this.rooms.values()).reduce((sum, { room }) => sum + room.playing, 0); }
  /** A room has taken this device in */
  has(device: Device): boolean { return !!this.where.get(device)?.room.has(device); }

  /** false: none of our pages does that. One page is in one room for as long as it is open. */
  receive(device: Visitor, message: ToServer): boolean {
    const old = this.where.get(device);
    if (message.t !== 'hi') { if (old) this.safely(old, () => old.room.receive(device, message)); return true; }
    if (old && old.id !== message.room) return false;
    if (message.version !== this.options.version) { device.send({ t: 'no', why: 'version' }); return true; }
    const kept = old ?? this.rooms.get(message.room) ?? this.open(message.room, device);
    if (!kept) { device.send({ t: 'no', why: 'full' }); return true; }
    this.where.set(device, kept);
    this.safely(kept, () => kept.room.receive(device, message));
    if (!kept.room.has(device)) this.where.delete(device);
    this.tidy(kept);
    return true;
  }
  close(device: Device): void {
    const kept = this.where.get(device);
    if (!kept) return;
    this.where.delete(device);
    this.safely(kept, () => kept.room.close(device));
    this.tidy(kept);
  }
  /** All ticks that are due. Returns the milliseconds until the next one, null: there is nothing to do. */
  pass(): number | null {
    const now = this.options.now();
    if (!this.rooms.size) { this.due = 0; return null; }
    if (!this.due || now - this.due > CATCH_UP * TICK) this.due = now;
    for (; this.due <= now; this.due += TICK) {
      for (const kept of this.rooms.values()) {
        kept.emptyFor = kept.room.empty ? kept.emptyFor + TICK : 0;
        if (kept.emptyFor > KEEP) { this.rooms.delete(kept.id); continue; }
        this.safely(kept, () => kept.room.step());
      }
    }
    return Math.max(0, this.due - now);
  }

  /** One broken room must not take the others with it. Its devices come back into a new one. */
  private safely(kept: Kept, what: () => void): void {
    try { what(); } catch (e) {
      console.error('A room is broken', e);
      this.rooms.delete(kept.id);
      for (const [device, its] of this.where) if (its === kept) { this.where.delete(device); device.send({ t: 'no', why: 'broken' }); }
    }
  }
  /** Nobody comes back to a room in which nobody ever sat */
  private tidy(kept: Kept): void { if (kept.room.empty && !kept.room.used) this.rooms.delete(kept.id); }
  /** null: there is no room for another one */
  private open(id: string, { address }: Visitor): Kept | null {
    const same = address === null ? [] : Array.from(this.rooms.values()).filter((k) => k.address === address);
    if (same.length >= MOST_PER_ADDRESS) {
      // The one that nobody has been in for the longest time
      const left = same.reduce((a, b) => (b.emptyFor > a.emptyFor ? b : a));
      if (!left.room.empty) return null;
      this.rooms.delete(left.id);
    }
    if (this.rooms.size >= this.options.most) return null;
    const kept: Kept = { id, address, emptyFor: 0, room: new Room({
      version: this.options.version,
      seed: () => 1 + Math.floor(Math.random() * 0x7fffffff),
      fill: withBots,
      color: freeColor,
    }) };
    this.rooms.set(id, kept);
    return kept;
  }
}
