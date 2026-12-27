/** All rooms of the server, one for each visit of the lobby, and the one clock for them. */
import type { ToDevice, ToServer } from '../src/net/messages';
import { Room, type Device } from '../src/net/room';
import { freeColor, withBots } from '../src/people';

const TICK = 1000 / 60;
/** The computer was busy for longer than so many ticks: then the time is lost, instead of making it worse */
const CATCH_UP = 30;
/** Nobody is there: the room waits so long for them, in milliseconds */
const KEEP = 120_000;

export interface RoomsOptions { version: string; most: number; now(): number }
interface Kept { room: Room; emptyFor: number }

export class Rooms {
  private readonly rooms = new Map<string, Kept>();
  private readonly where = new Map<Device, Room>();
  private due = 0;

  constructor(private readonly options: RoomsOptions) {}

  get count(): number { return this.rooms.size; }
  /** So many people are in the middle of a match */
  get playing(): number { return Array.from(this.rooms.values()).reduce((sum, { room }) => sum + room.playing, 0); }

  receive(device: Device, message: ToServer): void {
    const room = message.t === 'hi' ? this.enter(device, message.room) : this.where.get(device);
    room?.receive(device, message);
  }
  close(device: Device): void {
    this.where.get(device)?.close(device);
    this.where.delete(device);
  }
  /** All ticks that are due. Returns the milliseconds until the next one, null: there is nothing to do. */
  pass(): number | null {
    const now = this.options.now();
    if (!this.rooms.size) { this.due = 0; return null; }
    if (!this.due || now - this.due > CATCH_UP * TICK) this.due = now;
    for (; this.due <= now; this.due += TICK) {
      for (const [id, kept] of this.rooms) {
        kept.emptyFor = kept.room.empty ? kept.emptyFor + TICK : 0;
        if (kept.emptyFor > KEEP) { this.rooms.delete(id); continue; }
        try { kept.room.step(); } catch (e) {
          // One broken room must not take the others with it. Its devices come back into a new one.
          console.error('A room is broken', e);
          this.rooms.delete(id);
          for (const [device, room] of this.where) if (room === kept.room) { this.where.delete(device); device.send({ t: 'no', why: 'broken' }); }
        }
      }
    }
    return Math.max(0, this.due - now);
  }

  private enter(device: Device, id: string): Room | null {
    const old = this.where.get(device);
    let kept = this.rooms.get(id);
    if (old && old !== kept?.room) old.close(device);
    if (!kept) {
      if (this.rooms.size >= this.options.most) { device.send({ t: 'no', why: 'full' } satisfies ToDevice); return null; }
      this.rooms.set(id, kept = { emptyFor: 0, room: new Room({
        version: this.options.version,
        seed: () => 1 + Math.floor(Math.random() * 0x7fffffff),
        fill: withBots,
        color: freeColor,
      }) });
    }
    this.where.set(device, kept.room);
    return kept.room;
  }
}
