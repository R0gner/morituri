/** The line to the server, for as long as the page is open. If it breaks it is opened anew, and everybody gets their place back. */
import type { Lobby } from './lobby';
import { Client } from './net/client';
import type { No, Seat, ToDevice, ToServer, Where, Wish } from './net/messages';

declare const __RULES__: string;
/** Seconds: the server says something 60 times in each of them */
const SILENT = 4, AGAIN = [0.3, 1, 2, 4] as const;
/** Seconds until somebody is told that it does not go on */
const NOTICE = 0.5;
/** Seconds: the server only hears so often that somebody is still there */
const TOUCH = 60;
const LOADED = 'morituri-loaded-for';

export type LineState = 'fine' | 'waiting' | 'lost' | Exclude<No, 'broken'>;
/** Trying again by itself would not help, or would take the place away from another page */
const FINAL: readonly (LineState | null)[] = ['version', 'taken', 'moved', 'unknown', 'crowded', 'closed', 'tries'];

/** Who sits at this device, and in which room */
export interface Table {
  where(): Where;
  seats(): Seat[];
  /** The room has this code, and we are in it */
  called?(code: string): void;
}

export class Line {
  readonly client = new Client((message) => this.send(message));
  private socket: WebSocket | null = null;
  private silent = 0;
  private stuck = 0;
  private tries = 0;
  /** Seconds until the next try */
  private next = 0;
  /** Seconds since there was a line for the last time */
  private without = 0;
  private wish: Wish | null = null;
  private refused: LineState | null = null;
  private touch = false;
  private told = Infinity;
  private over = false;

  constructor(private readonly table: Table) { this.hello(); }

  get state(): LineState {
    if (this.refused) return this.refused;
    if (this.without > NOTICE * 2) return 'lost';
    return this.stuck > NOTICE ? 'waiting' : 'fine';
  }

  /** A match, please. Also before there is a line, then as soon as there is one. */
  go(wish: Wish): void {
    if (this.client.ready) this.client.go(wish); else this.wish = wish;
  }

  /** Here and not on the other page */
  again(): void {
    this.refused = null;
    this.next = this.tries = 0;
  }

  /** For every picture. sample: what the people here do now. */
  pass(seconds: number, sample: () => Readonly<Record<string, number>>): void {
    if (this.over) return;
    this.told += seconds;
    if (this.touch && this.told > TOUCH && this.client.ready) { this.told = 0; this.touch = false; this.send({ t: 'here' }); }
    const { client } = this, open = this.socket?.readyState === WebSocket.OPEN;
    this.without = open && client.ready ? 0 : this.without + seconds;
    this.stuck = client.ready && client.waiting ? this.stuck + seconds : 0;
    // A page that was in the background for long has not heard anything because it slept
    this.silent += Math.min(seconds, 0.5);
    if (this.socket && this.silent > SILENT) this.drop();
    if (!this.socket && !FINAL.includes(this.refused)) {
      this.next -= seconds;
      if (this.next <= 0) this.open();
    }
    client.pass(seconds, sample);
  }

  private open(): void {
    const address = new URL('ws', location.href.split(/[?#]/)[0]);
    address.protocol = address.protocol.replace('http', 'ws');
    const socket = new WebSocket(address);
    this.socket = socket;
    this.silent = 0;
    this.next = AGAIN[Math.min(this.tries++, AGAIN.length - 1)]!;
    socket.onopen = () => { this.client.opened(); this.hello(); };
    socket.onmessage = ({ data }) => {
      if (this.socket !== socket) return;
      this.silent = 0;
      this.receive(JSON.parse(String(data)) as ToDevice);
    };
    socket.onclose = () => { if (this.socket === socket) this.socket = null; };
  }
  private drop(): void {
    const { socket } = this;
    this.socket = null;
    socket?.close();
  }
  private receive(message: ToDevice): void {
    if (message.t === 'no') { this.no(message.why); return; }
    if (message.t === 'code') { this.table.called?.(message.code); return; }
    if (message.t === 'whole') { this.tries = 0; this.refused = null; }
    this.client.receive(message);
    if (message.t !== 'whole' || !this.wish) return;
    this.client.go(this.wish);
    this.wish = null;
  }
  private no(why: No): void {
    this.refused = why === 'broken' ? null : why;
    this.drop();
    if (why !== 'version') return;
    // The rules here are older than those of the server: the page of now fits. Only once, or it would go on for ever.
    try {
      if (sessionStorage.getItem(LOADED) === __RULES__) return;
      sessionStorage.setItem(LOADED, __RULES__);
    } catch { return; }
    location.reload();
  }

  /** Says who sits here, now that it has changed */
  hello(): void {
    const seats = this.table.seats();
    this.client.sits(seats.map((s) => s.id));
    this.send({ t: 'hi', version: __RULES__, seats, ...this.table.where() });
  }
  /** Somebody here has pressed something, wherever */
  touched(): void { this.touch = true; }
  /** For good. Their places are free at once, no bot keeps them. */
  close(): void {
    this.send({ t: 'hi', version: __RULES__, seats: [], ...this.table.where() });
    this.over = true;
    this.drop();
  }
  private send(message: ToServer): void { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }
}

/** The seats that the lobby has given out on this device */
export class Visit implements Table {
  private sitting: ReadonlySet<string> = new Set();
  constructor(private readonly lobby: Lobby) {}
  where(): Where {
    const { group, start } = this.lobby;
    return { room: start.visit, group: { revision: group.revision, people: group.people.map((p) => p.id) } };
  }
  seats(): Seat[] {
    const { seats, group } = this.lobby, sitting = seats.flatMap((s): Seat[] => {
      const person = group.people.find((p) => p.id === s.person);
      // Whoever still chooses their figure on their phone comes when they are done
      return person && (!person.choosing || this.sitting.has(person.id)) ? [{ id: person.id, key: s.key, name: person.name, color: person.color }] : [];
    });
    this.sitting = new Set(sitting.map((s) => s.id));
    return sitting;
  }
}
