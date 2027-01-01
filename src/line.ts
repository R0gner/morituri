/** The connection of a page online, for as long as it is open. couchgames-sdk/net keeps it and decides who puts the inputs in order. If a room is gone it is opened anew, and everybody gets their place back. */
import { open, type Into, type Net, type NetError } from 'couchgames-sdk/net';
import type { Lobby } from './lobby';
import { Client } from './net/client';
import { Joined, type Group, type No, type Seat, type ToDevice, type ToServer, type Wish } from './net/messages';
import { rules } from './online';

declare const __RULES__: string;
const AGAIN = [0.3, 1, 2, 4] as const;
/** Seconds until somebody is told that it does not go on */
const NOTICE = 0.5;
/** Seconds: it is only said so often that somebody is still there */
const TOUCH = 60;
const LOADED = 'morituri-loaded-for', PLACE = 'morituri-place';

/** Only rooms with a code. unknown: there is none with it. tries: too many wrong codes. closed: nobody has done anything in it for long.
 * Everywhere, refused: the room does not want this device. */
export type LineState = 'fine' | 'waiting' | 'lost' | No | 'version' | 'unknown' | 'tries' | 'closed' | 'refused';
/** Trying again by itself would not help, or would take the place away from another page */
const FINAL: readonly (LineState | null)[] = ['version', 'taken', 'moved', 'unknown', 'crowded', 'closed', 'refused', 'tries'];

/** Who sits at this device, and in which room */
export interface Table {
  into(): Into;
  seats(): Seat[];
  /** Who is in the visit of the lobby. Without a lobby there is none. */
  group?(): Group;
  /** The room has this code, and we are in it */
  called?(code: string): void;
}

export class Line {
  readonly client = new Client((message, quick) => this.send(message, quick));
  private net: Net | null = null;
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

  constructor(private readonly table: Table, private direct = true) { this.client.sits(table.seats().map((s) => s.id)); }

  get state(): LineState {
    if (this.refused) return this.refused;
    if (this.without > NOTICE * 2) return 'lost';
    return this.stuck > NOTICE ? 'waiting' : 'fine';
  }
  /** Who puts the inputs in order: the server, the page of somebody else, or this one */
  get computes(): Net['computes'] | null { return this.net?.computes ?? null; }
  get directAllowed(): boolean { return this.direct; }
  /** Off: everybody in the room plays over the server. */
  allowDirect(on: boolean): void { this.direct = on; this.net?.allowDirect(on); }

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
    const { client, net } = this, way = net?.way ?? null;
    this.without = net?.status === 'on' && client.ready ? 0 : this.without + seconds;
    this.stuck = client.ready && client.waiting ? this.stuck + seconds : 0;
    if (way !== null) client.roundTrip = way / 1000;
    if (!net && !FINAL.includes(this.refused)) {
      this.next -= seconds;
      if (this.next <= 0) this.open();
    }
    client.pass(seconds, sample);
  }

  private open(): void {
    const address = new URL('ws', location.href.split(/[?#]/)[0]), into = this.table.into(), token = placeIn(into), joined = new Joined();
    address.protocol = address.protocol.replace('http', 'ws');
    this.next = AGAIN[Math.min(this.tries++, AGAIN.length - 1)]!;
    this.client.opened();
    let called = '';
    const mine = (what: () => void) => (): void => { if (this.net === net) what(); };
    const net: Net = open({ url: address.href, build: __RULES__, rules, into: token ? { token } : into, direct: this.direct }, {
      message: (data) => mine(() => { const message = joined.add(String(data)); if (message) this.receive(message); })(),
      changed: mine(() => {
        if (!net.token || net.status === 'ended') return;
        if (net.code && net.code !== called) this.table.called?.(called = net.code);
        keepPlace(this.table.into(), net.token);
      }),
      // What was begun is not finished, and comes anew
      anew: () => joined.clear(),
      ended: (why) => mine(() => { this.net = null; this.ended(why, into, !!token); })(),
    });
    this.net = net;
    this.hello();
  }
  /** The place is free at once */
  private drop(): void {
    const { net } = this;
    this.net = null;
    keepPlace(null);
    net?.leave();
  }
  private receive(message: ToDevice): void {
    if (message.t === 'no') { this.refused = message.why; this.drop(); return; }
    if (message.t === 'whole') { this.tries = 0; this.refused = null; }
    this.client.receive(message);
    if (message.t !== 'whole' || !this.wish) return;
    this.client.go(this.wish);
    this.wish = null;
  }
  private ended(why: NetError, into: Into, back: boolean): void {
    const code = 'code' in into && !into.again;
    // The page that has our place keeps it
    if (why !== 'moved') keepPlace(null);
    switch (why) {
      case 'version': this.refused = 'version'; this.load(); return;
      case 'moved': this.refused = 'moved'; return;
      case 'idle': this.refused = 'closed'; return;
      case 'refused': this.refused = 'refused'; return;
      case 'notFound': this.refused = 'unknown'; return;
      case 'busy': this.refused = code ? 'tries' : 'full'; return;
      case 'full': this.refused = 'name' in into ? 'full' : 'crowded'; return;
      // The room is gone, or only our place in it: from the beginning
      default: this.refused = null; if (back || why === 'lost') this.next = 0;
    }
  }
  /** The rules here are older than those of the server: the page of now fits. Only once, or it would go on for ever. */
  private load(): void {
    try {
      if (sessionStorage.getItem(LOADED) === __RULES__) return;
      sessionStorage.setItem(LOADED, __RULES__);
    } catch { return; }
    location.reload();
  }

  /** Says who sits here, now that it has changed */
  hello(): void {
    const seats = this.table.seats(), group = this.table.group?.();
    this.client.sits(seats.map((s) => s.id));
    this.send({ t: 'hi', seats, ...(group && { group }) });
  }
  /** Somebody here has pressed something, wherever */
  touched(): void { this.touch = true; }
  /** For good. Their places are free at once, no bot keeps them. */
  close(): void {
    this.over = true;
    this.drop();
  }
  private send(message: ToServer, quick = false): void { this.net?.send(JSON.stringify(message), quick ? 'quick' : 'reliable'); }
}

/** The place that this page had in the room before it was loaded again. Whoever has the token has the place, so it stays in this tab. */
const roomOf = (into: Into): string => ('name' in into ? into.name : 'code' in into ? into.code : '');
function keepPlace(into: Into | null, token = ''): void {
  try { if (into && roomOf(into)) sessionStorage.setItem(PLACE, JSON.stringify([roomOf(into), token])); else sessionStorage.removeItem(PLACE); } catch { /* then it gets a new one */ }
}
function placeIn(into: Into): string | null {
  try {
    const [room, token] = JSON.parse(sessionStorage.getItem(PLACE) ?? '[]') as unknown[];
    return roomOf(into) && room === roomOf(into) && typeof token === 'string' ? token : null;
  } catch { return null; }
}

/** 64 bits of a text, always the same ones. Far fewer than a key has, so nobody can get back to it. */
export function shortOf(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [a, b].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}

/** The seats that the lobby has given out on this device */
export class Visit implements Table {
  /** For each person what stands for their key here */
  private readonly keys = new Map<string, string>();
  private sitting: ReadonlySet<string> = new Set();
  constructor(private readonly lobby: Lobby) {}
  into(): Into { return { name: this.lobby.start.visit }; }
  /** Whoever puts the inputs in order is told the keys of all, and that may be somebody's page. The key of the lobby is not for them, and cannot be found out from this. */
  private keyOf(key: string): string {
    let short = this.keys.get(key);
    if (short === undefined) this.keys.set(key, short = shortOf(`${this.lobby.start.visit} ${key}`));
    return short;
  }
  group(): Group { const { revision, people } = this.lobby.group; return { revision, people: people.map((p) => p.id) }; }
  seats(): Seat[] {
    const { seats, group } = this.lobby, sitting = seats.flatMap((s): Seat[] => {
      const person = group.people.find((p) => p.id === s.person);
      // Whoever still chooses their figure on their phone comes when they are done
      return person && (!person.choosing || this.sitting.has(person.id)) ? [{ id: person.id, key: this.keyOf(s.key), name: person.name, color: person.color }] : [];
    });
    this.sitting = new Set(sitting.map((s) => s.id));
    return sitting;
  }
}
