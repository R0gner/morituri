/**
 * What is there once for everybody: it orders the inputs, says for every tick which ones count, and computes the same stage as everybody.
 * It runs on the server or in the page of one of them (couchgames-sdk/net decides that), and goes on somewhere else with save() and
 * load(). So it knows neither, and everything it needs to go on is in its state.
 */
import type { Data, Game, Out } from 'couchgames-sdk/net';
import type { Person } from '../sim';
import { arenas, checkStage, sure } from './check';
import { read, sumOf, write } from './copy';
import { digestOf } from './digest';
import { groupOf, isObject, isWhole, list, MOST_ORDERS, MOST_PEOPLE, orderOf, parts, seatOf, toServer, wishOf, type Group, type Have, type Hi, type Member, type No, type Seat, type ToDevice, type ToServer, type Wish } from './messages';
import { missingOf } from './ready';
import { buttonsOf, createStage, isIn, isPacked, NOTHING, tick, withButtons, type Act, type Order, type Stage } from './stage';

const SECOND = 60;
/** Ticks: without inputs for so long somebody stands still, then a bot plays for them */
const STILL = SECOND / 2, BOT = 10 * SECOND;
/** Inputs for a time so far ahead are nonsense */
const AHEAD = 2 * SECOND;
const TELL_EARLY = 30;
/** Whoever has pressed and moved nothing for so long does not hold up a new version */
const IDLE = 60 * SECOND;
/** Devices on which nobody has a place yet: everybody there still chooses their figure */
const MOST_WATCHING = 8;
/** So many different people in one visit. Their keys count for as long as the room is there. */
const MOST_KNOWN = 64;
/** Ticks that a new one waits to hear what the devices have, before it goes on without the rest of them */
const HEARS = SECOND / 2;
/** Of the time that went by meanwhile so many ticks are made up for at most */
const CATCH_UP = 30;
/** Inputs may come so many ticks before they are needed, as in client.ts */
const EARLY = 1;
/** Long ago, and not said yet, as numbers that JSON keeps */
const NEVER = -1e9, UNSAID = 1e9;

interface Place { seat: Seat; /** The device they sit at */ device: number; waiting: Map<number, number>; last: number; heard: number; late: number; /** What came last, and when that was something new */ said: number; changed: number }
/** A device. inside: it has a place in the room, also if nobody sits there. seats: the ids of who does, in the order in which its inputs come. */
interface Device {
  here: boolean;
  inside: boolean;
  no: No | null;
  /** What it gets instead of orders: the question what it has, or everything */
  wants: 'have' | 'whole' | null;
  early: number;
  /** Its inputs are known up to this tick */
  to: number;
  seats: readonly string[];
}

export interface RoomOptions {
  seed(): number;
  /** Bots for the free places, with names and colours that nobody has */
  fill(people: readonly Person[], count: number): Person[];
  /** A colour that nobody has */
  color(taken: readonly string[]): string;
}

const alike = (a: Order, b: Order): boolean => {
  const x = a.inputs ?? {}, y = b.inputs ?? {}, keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => x[k] === y[k]) && JSON.stringify(a.acts ?? []) === JSON.stringify(b.acts ?? []);
};

const isDigest = (v: unknown): v is string => typeof v === 'string' && /^[\da-f]{32}$/.test(v);

export class Room implements Game {
  stage: Stage = createStage();
  private places: Place[] = [];
  private readonly devices = new Map<number, Device>();
  private acts: Act[] = [];
  private bots = 0;
  /** Of everybody who ever sat here: an id belongs to the first key that came with it. Here and in the seats is only its digest, because the state goes to the page of one of them. */
  private readonly keys = new Map<string, string>();
  /** The newest list of the lobby that a device has brought */
  private group: Group = { revision: 0, people: [] };
  /** The visit of a lobby, or a room with a code. null: nobody has said it yet. */
  private lobby: boolean | null = null;
  /** Somebody has come, left or changed: told once for each tick, however many it were */
  private news = false;
  private wish: Wish | null = null;
  /** Ticks since somebody has touched a page */
  private untouched = 0;
  /** The last orders, for whoever has missed some */
  private past: Order[] = [];
  /** It goes on here since a moment ago, and the devices may know more than the state it began with */
  private hears: { left: number; from: Map<number, Have> } | null = null;

  constructor(private readonly out: Out, private readonly options: RoomOptions) {}

  // What couchgames-sdk/net asks for

  join(place: number): boolean {
    this.devices.set(place, { here: false, inside: false, no: null, wants: null, early: UNSAID, to: 0, seats: [] });
    return true;
  }
  here(place: number): void {
    const device = this.devices.get(place);
    if (!device) return;
    device.here = true;
    if (device.no) this.say(place, { t: 'no', why: device.no });
    if (!device.inside) return;
    Object.assign(device, { wants: 'have', early: UNSAID });
    this.say(place, { t: 'have' });
    this.news = true;
  }
  away(place: number): void {
    const device = this.devices.get(place);
    if (!device) return;
    device.here = false;
    this.news = true;
  }
  leave(place: number): void {
    this.devices.delete(place);
    this.news = true;
    this.keep((p) => p.device !== place);
  }
  message(place: number, data: Data): void {
    const message = typeof data === 'string' ? toServer(data, arenas) : null;
    if (message) this.receive(place, message);
  }
  /** Nothing is seen of a short stop before a match, after it, and while everybody looks at the score */
  get quiet(): boolean { const { match, counted } = this.stage; return !match || !!match.winner || counted; }
  get playing(): boolean { return this.players > 0; }
  /** So many people are in a match that is not over, and have done something lately */
  get players(): number {
    const { match, tick: now } = this.stage;
    return match && !match.winner ? this.places.filter((p) => this.isHere(p) && now - p.heard < BOT && now - p.changed < IDLE).length : 0;
  }

  /** For so many ticks nobody has touched a page. A room with a code is closed after a while (couchgames-sdk/net), a visit ends with its lobby. */
  get idle(): number { return this.lobby === false ? this.untouched : 0; }

  save(): Uint8Array {
    const { places, devices, acts, bots, keys, group, lobby, wish, untouched, past } = this;
    const rest = { places: places.map((p) => ({ ...p, waiting: Array.from(p.waiting) })), devices: Array.from(devices), acts, bots, keys: Array.from(keys), group, lobby, wish, untouched, past };
    return new TextEncoder().encode(`${write(this.stage)}\n${JSON.stringify(rest)}`);
  }
  load(state: Uint8Array): void {
    const [stage = '', text = ''] = new TextDecoder().decode(state).split('\n'), v: unknown = JSON.parse(text);
    this.stage = checkStage(read(stage));
    sure(isObject(v), 'the room');
    const number = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n), all = <T>(what: string, most: number, check: (one: unknown) => T | null): T[] => { const out = list(v[what], most, check); sure(out, what); return out; };
    const pair = (one: unknown): one is [unknown, unknown] => Array.isArray(one) && one.length === 2;
    for (const [place, device] of all('devices', 200, (one) => (pair(one) && isWhole(one[0], 1, Number.MAX_SAFE_INTEGER) && isObject(one[1]) ? one as [number, Record<string, unknown>] : null))) {
      const { inside, no, to } = device, seats = list(device['seats'], MOST_PEOPLE, (id) => (typeof id === 'string' ? id : null));
      sure(seats && typeof inside === 'boolean' && (no === null || typeof no === 'string') && number(to), 'a device');
      // Who is here is said anew
      this.devices.set(place, { here: false, inside, no: no as No | null, wants: null, early: UNSAID, to: this.stage.tick, seats });
    }
    this.places = all('places', MOST_PEOPLE, (one) => {
      const seat = isObject(one) ? seatOf(one['seat']) : null;
      if (!isObject(one) || !seat || !isDigest(seat.key)) return null;
      const { device, last, heard, late, said, changed } = one, waiting = list(one['waiting'], 2 * AHEAD, (w) => (pair(w) && number(w[0]) && isPacked(w[1]) ? w as [number, number] : null));
      return waiting && this.devices.has(device as number) && isPacked(last) && number(heard) && isWhole(late, 0, 63) && isPacked(said) && number(changed) ? { seat, device: device as number, waiting: new Map(waiting), last, heard, late, said, changed } : null;
    });
    for (const [id, key] of all('keys', MOST_KNOWN, (one) => (pair(one) && typeof one[0] === 'string' && one[0].length <= 80 && isDigest(one[1]) ? one as [string, string] : null))) this.keys.set(id, key);
    const orders = all('past', MOST_ORDERS, (o) => orderOf(o, arenas)), acts = orderOf({ acts: v['acts'] }, arenas)?.acts, group = groupOf(v['group']), { bots, lobby, wish, untouched } = v;
    sure(acts && group && isWhole(bots, 0, MOST_PEOPLE) && (lobby === null || typeof lobby === 'boolean') && isWhole(untouched, 0, Number.MAX_SAFE_INTEGER) && orders.length <= this.stage.tick, 'the rest');
    Object.assign(this, { past: orders, acts: acts.slice(), group, bots, lobby, untouched, wish: wish === null ? null : wishOf(wish, arenas), hears: { left: HEARS, from: new Map() }, news: true });
  }

  // Sixty times in a second

  tick(): void {
    if (this.hears && !this.heardAll(this.hears)) return;
    this.step();
  }
  private step(): void {
    const { stage } = this, now = stage.tick + 1, inputs: Record<string, number> = {};
    this.untouched++;
    this.tell();
    for (const p of this.places) {
      const input = this.inputFor(p, now);
      // The stage only knows who is in the match
      if (!isIn(stage, p.seat.id)) continue;
      if ((stage.inputs[p.seat.id] ?? NOTHING) !== input) inputs[p.seat.id] = input;
      const silent = now - p.heard;
      if (silent >= BOT && !stage.away.includes(p.seat.id)) this.acts.push({ t: 'away', person: p.seat.id, on: true });
      if (silent <= STILL && stage.away.includes(p.seat.id)) this.acts.push({ t: 'away', person: p.seat.id, on: false });
    }
    const order: Order & { inputs?: Record<string, number>; acts?: Act[] } = {};
    if (Object.keys(inputs).length) order.inputs = inputs;
    if (this.acts.length) order.acts = this.acts.splice(0);
    this.follow(order);
    // Everybody gets the same, so it is written once
    const told = parts({ t: 'order', tick: stage.tick, ...order, ...(stage.tick % SECOND ? {} : { sum: sumOf(stage) }) });
    let whole: string[] | null = null;
    for (const [place, device] of this.inside()) {
      if (!device.here || device.wants === 'have') continue;
      if (device.wants) { Object.assign(device, { wants: null, to: stage.tick }); whole ??= parts({ t: 'whole', stage: write(stage) }); this.send(place, whole); } else this.send(place, told);
      if (stage.tick % TELL_EARLY || device.early === UNSAID) continue;
      this.say(place, { t: 'early', ticks: device.early });
      device.early = UNSAID;
    }
  }
  private follow(order: Order): void {
    tick(this.stage, order);
    this.past.push(order);
    if (this.past.length > MOST_ORDERS) this.past.shift();
  }

  // Somebody else has done it until now

  /** Whether it can go on: everybody has said what they have, or it took too long */
  private heardAll({ left, from }: NonNullable<Room['hears']>): boolean {
    const { stage } = this, missing = Array.from(this.inside()).some(([place, d]) => d.here && d.wants === 'have' && !from.has(place));
    if (missing && left > 0) { this.hears!.left--; return false; }
    this.hears = null;
    const before = stage.tick;
    this.goOver(Array.from(from.values()));
    for (const p of this.places) {
      if (stage.tick > before) p.last = p.said = stage.inputs[p.seat.id] ?? NOTHING;
      for (const at of p.waiting.keys()) if (at <= stage.tick) p.waiting.delete(at);
    }
    const early: number[] = [];
    let ahead = 0;
    for (const [place, have] of from) {
      const device = this.devices.get(place);
      if (!device?.inside) continue;
      this.did(place, device, have);
      ahead = Math.max(ahead, have.tick - stage.tick);
      if (device.seats.length && have.inputs.length) early.push(device.to - stage.tick - 1 - EARLY);
    }
    // Time went on for them meanwhile, and they have said what they did
    for (let behind = Math.min(CATCH_UP, Math.max(ahead, early.length ? Math.min(...early) : 0)); behind > 0; behind--) this.step();
    for (const [place, have] of from) {
      const device = this.devices.get(place);
      if (device?.inside) this.answer(place, device, have);
    }
    return true;
  }
  /** The orders that were given after this state. What two devices say the same has happened. If there is only one device its word counts, but no match begins or ends with it. */
  private goOver(all: readonly Have[]): void {
    const { stage } = this, alone = Array.from(this.inside()).filter(([, d]) => d.here).length < 2;
    const orderAt = ({ tick: known, orders }: Have, at: number): Order | undefined => orders[at - 1 - (known - orders.length)];
    let same = all.filter((have) => this.sameWay(have));
    for (;;) {
      const next = same.flatMap((have) => { const order = orderAt(have, stage.tick + 1); return order ? [{ have, order }] : []; });
      const groups = next.map(({ order }) => next.filter((o) => alike(o.order, order))), most = groups.reduce<typeof next>((a, b) => (b.length > a.length ? b : a), []), order = most[0]?.order;
      if (!order || (most.length < 2 && (!alone || order.acts?.some((a) => a.t === 'start' || a.t === 'stop')))) return;
      this.follow(order);
      for (const act of order.acts ?? []) if (act.t === 'start') this.bots = act.people.some((p) => p.bot) ? act.people.length : 0;
      same = most.map((o) => o.have);
    }
  }
  /** What the people at a device did, as it says. Of the orders that nobody else knows only their own inputs count. */
  private did(place: number, device: Device, { tick: known, orders, at, inputs }: Have): void {
    const { tick: now } = this.stage, first = known - orders.length + 1, counts = (tick: number): boolean => tick > now && tick <= now + AHEAD;
    device.to = now;
    for (const p of this.places) {
      if (p.device !== place) continue;
      if (inputs.length) p.heard = now;
      orders.forEach((order, i) => { const input = order.inputs?.[p.seat.id]; if (input !== undefined && counts(first + i)) p.waiting.set(first + i, input); });
    }
    this.inputs(place, device, at, inputs);
  }
  private have(place: number, device: Device, have: Have): void {
    if (device.wants === 'whole') return;
    if (this.hears) { this.hears.from.set(place, have); return; }
    this.did(place, device, have);
    this.answer(place, device, have);
  }
  /** Whether the orders that a device knows are the ones of here, as far as both know them */
  private sameWay({ tick: known, orders }: Have): boolean {
    const { stage, past } = this, first = stage.tick - past.length, from = known - orders.length;
    return orders.every((order, i) => { const mine = past[from + i - first]; return !mine || alike(order, mine); });
  }
  /** Whether a device that knows everything up to `known` has got there the same way. If it was heard too late it may not have. */
  private agrees(have: Have): boolean {
    const { stage, past } = this, { tick: known } = have;
    return known > 0 && known <= stage.tick && known >= stage.tick - past.length && this.sameWay(have);
  }
  private answer(place: number, device: Device, have: Have): void {
    const { tick: known } = have, { stage, past } = this, missed = stage.tick - known;
    device.wants = this.agrees(have) ? null : 'whole';
    if (!device.wants) this.say(place, { t: 'orders', from: known + 1, orders: missed ? past.slice(-missed) : [] });
  }

  // What the devices say

  receive(place: number, message: ToServer): void {
    const device = this.devices.get(place);
    if (!device) return;
    if (message.t === 'hi') { this.sit(place, device, message); return; }
    if (!device.inside) return;
    switch (message.t) {
      case 'in': this.inputs(place, device, message.at, message.inputs); return;
      case 'go': this.untouched = 0; this.go(place, message.wish); return;
      case 'here': this.untouched = 0; return;
      case 'stop': if (this.stage.match && !this.acts.some((a) => a.t === 'stop')) this.acts.push({ t: 'stop' }); return;
      case 'whole': if (!device.wants) device.wants = 'whole'; return;
      case 'have': this.have(place, device, message);
    }
  }
  private send(place: number, texts: readonly string[]): void { for (const text of texts) this.out.send(place, text); }
  private say(place: number, message: ToDevice): void { this.send(place, parts(message)); }
  private *inside(): Iterable<[number, Device]> { for (const one of this.devices) if (one[1].inside) yield one; }
  private isHere(p: Place): boolean { const device = this.devices.get(p.device); return !!device?.here && device.inside; }

  private inputFor(p: Place, now: number): number {
    const there = p.waiting.get(now);
    p.waiting.delete(now);
    if (there !== undefined) p.last = there;
    if (now - p.heard > STILL) p.last = NOTHING;
    // A tap that came too late still counts, only later
    const input = withButtons(p.last, p.late);
    p.late = 0;
    return input;
  }
  private inputs(place: number, device: Device, at: number, steps: readonly number[][]): void {
    const own = device.seats.map((id) => this.places.find((p) => p.seat.id === id && p.device === place)), { tick: now } = this.stage, newest = at + steps.length - 1;
    // Every message says the last ones again, because one may be lost
    if (newest <= device.to || at > now + AHEAD) return;
    // The newest one says how early this device is
    device.early = Math.min(device.early, newest - (now + 1));
    steps.forEach((step, i) => {
      if (at + i > device.to) own.forEach((p, n) => {
        const input = step[n];
        if (!p || input === undefined) return;
        p.heard = now;
        if (input !== p.said) Object.assign(p, { said: input, changed: now });
        if (at + i > now) { p.waiting.set(at + i, input); return; }
        p.late |= buttonsOf(input) & ~buttonsOf(p.last);
        p.last = input;
      });
    });
    device.to = newest;
  }
  private sit(place: number, device: Device, hi: Hi): void {
    const group = hi.group ?? null, all = hi.seats.map((s): Seat => ({ ...s, key: digestOf(s.key) }));
    this.lobby ??= !!group;
    if (this.lobby !== !!group) return;
    // Without a lobby there is no list: every device speaks for those who sit there
    const { group: old, keys } = this, known = (id: string): boolean => old.people.includes(id);
    // Whoever left while this device had an older list does not come back with it. They sit down with its next list.
    const seats = group && group.revision < old.revision ? all.filter((s) => known(s.id)) : all;
    // A list only counts from somebody who has been here before and stands in the one before it, as long as there is such a person
    const newer = !!group && group.revision > old.revision && seats.length > 0 && seats.every((s) => group.people.includes(s.id))
      && (seats.some((s) => known(s.id) && keys.has(s.id)) || !this.places.some((p) => known(p.seat.id)));
    // Whoever sat here and does not any more has left, and so has whoever is not in the newest list of the lobby
    const stays = (p: Place): boolean => seats.some((s) => s.id === p.seat.id) || (p.device !== place && (!newer || !group || group.people.includes(p.seat.id)));
    const no = this.against(place, seats, this.places.filter(stays));
    if (no) { this.refuse(place, device, no); return; }
    if (newer && group) this.group = group;
    for (const s of seats) keys.set(s.id, s.key);
    this.keep(stays);
    const before = new Set<number>();
    for (const seat of seats) {
      const there = this.places.find((p) => p.seat.id === seat.id), taken = this.places.filter((p) => p !== there).map((p) => p.seat.color.toLowerCase());
      const color = taken.includes(seat.color.toLowerCase()) ? this.options.color(taken) : seat.color;
      if (there && there.device !== place) before.add(there.device);
      const sits: Place = there ?? { seat, device: place, waiting: new Map(), last: NOTHING, heard: this.stage.tick, late: 0, said: NOTHING, changed: NEVER };
      Object.assign(sits, { seat: { ...seat, color }, device: place });
      if (!there) this.places.push(sits);
    }
    if (!device.inside) Object.assign(device, { inside: true, no: null, wants: 'whole', early: UNSAID, to: this.stage.tick });
    device.seats = seats.map((s) => s.id);
    // The same people on another page now: this one would only watch and not know why
    for (const id of before) { const other = this.devices.get(id); if (other && !this.places.some((p) => p.device === id)) this.refuse(id, other, 'moved'); }
    this.news = true;
  }
  /** It is told why, and leaves by itself */
  private refuse(place: number, device: Device, why: No): void {
    Object.assign(device, { inside: false, no: why, wants: null });
    this.news = true;
    this.say(place, { t: 'no', why });
  }
  /** Why this device cannot sit down, before anything has changed. there: who would sit here besides. */
  private against(place: number, seats: readonly Seat[], there: readonly Place[]): No | null {
    if (seats.some((s) => (this.keys.get(s.id) ?? s.key) !== s.key)) return 'taken';
    const news = seats.filter((s) => !there.some((p) => p.seat.id === s.id)), strangers = seats.filter((s) => !this.keys.has(s.id)), full = this.lobby ? 'full' : 'crowded';
    if (there.length + news.length > MOST_PEOPLE || this.keys.size + strangers.length > MOST_KNOWN) return full;
    const watching = Array.from(this.inside()).filter(([d]) => d !== place && !this.places.some((p) => p.device === d));
    return !seats.length && watching.length >= MOST_WATCHING ? full : null;
  }
  private keep(stays: (p: Place) => boolean): void {
    const there = this.places.filter(stays);
    if (there.length === this.places.length) return;
    this.places = there;
    this.news = true;
  }
  private people(): Person[] { return this.places.map(({ seat: { id, name, color } }) => ({ id, name, color, bot: false })); }
  private all(): Person[] {
    const people = this.people();
    return people.length ? this.options.fill(people, Math.max(0, Math.min(MOST_PEOPLE, Math.max(2, this.bots)) - people.length)) : [];
  }
  /** What has changed since the last tick, once */
  private tell(): void {
    const { match } = this.stage, { news, wish } = this;
    this.news = false;
    this.wish = null;
    if (news) {
      const people = this.places.map((p): Member => ({ id: p.seat.id, name: p.seat.name, color: p.seat.color, here: this.isHere(p), ...(p.seat.ready && { ready: true }), ...(p.seat.gone && { gone: true }) })), told = parts({ t: 'room', people });
      for (const [place, { here }] of this.inside()) if (here) this.send(place, told);
    }
    if (!this.places.length) return;
    if (wish && (!match || match.winner)) {
      const { goal, arenas: chosen, fill, grade } = wish;
      this.bots = fill;
      // Whoever comes back to the page is not ready
      for (const { seat } of this.places) if (seat.ready) { delete seat.ready; this.news = true; }
      this.acts.push({ t: 'start', match: { goal, arenas: chosen, seed: this.options.seed() }, people: this.all(), grade });
      return;
    }
    if (!news || !match || match.winner) return;
    const people = this.all();
    // A device that only comes back changes nothing
    if (JSON.stringify(people) !== JSON.stringify(this.stage.people)) this.acts.push({ t: 'people', people });
  }
  /** Not while a match is going on: two may press at the same time */
  private go(place: number, wish: Wish): void {
    const own = this.places.filter((p) => p.device === place), { match, tick: now } = this.stage;
    if (!own.length || (match && !match.winner)) return;
    if (wish.all && missingOf(this.places.map((p) => ({ id: p.seat.id, ready: !!p.seat.ready, here: this.isHere(p) && !p.seat.gone }))).length) return;
    this.wish ??= wish;
    for (const p of own) p.changed = now;
  }
}
