/** The side of the server, without any network: it orders the inputs, says for every tick which ones count, and computes the same stage as everybody. */
import type { Person } from '../sim';
import { sumOf, write } from './copy';
import { MOST_PEOPLE, type Group, type Member, type Hi, type Seat, type ToDevice, type ToServer, type Wish } from './messages';
import { buttonsOf, createStage, isIn, NOTHING, tick, withButtons, type Act, type Order, type Stage } from './stage';

const SECOND = 60;
/** Ticks: without inputs for so long somebody stands still, then a bot plays for them, then their place is free */
const STILL = SECOND / 2, BOT = 10 * SECOND, FREE = 120 * SECOND;
/** Inputs for a time so far ahead are nonsense */
const AHEAD = 2 * SECOND;
const TELL_EARLY = 30;
/** Whoever has pressed and moved nothing for so long does not hold up a new version */
const IDLE = 60 * SECOND;
/** Devices on which nobody has a place yet: everybody there still chooses their figure */
const MOST_WATCHING = 8;
/** So many different people in one visit. Their keys count for as long as the room is there. */
const MOST_KNOWN = 64;

export interface Device { send(message: ToDevice): void }
interface Place { seat: Seat; device: Device | null; waiting: Map<number, number>; last: number; heard: number; late: number; /** What came last, and when that was something new */ said: number; changed: number }
/** seats: the ids of who sits at this device, in the order in which its inputs come */
interface State { early: number; asked: boolean; seats: readonly string[] }

export interface RoomOptions {
  /** Of the rules: only devices with the same ones can compute the same */
  version: string;
  seed(): number;
  /** Bots for the free places, with names and colours that nobody has */
  fill(people: readonly Person[], count: number): Person[];
  /** A colour that nobody has */
  color(taken: readonly string[]): string;
}

export class Room {
  readonly stage: Stage = createStage();
  private readonly places: Place[] = [];
  private readonly devices = new Map<Device, State>();
  private acts: Act[] = [];
  private bots = 0;
  /** Of everybody who ever sat here: an id belongs to the first key that came with it */
  private readonly keys = new Map<string, string>();
  /** The newest list of the lobby that a device has brought */
  private list: Group = { revision: 0, people: [] };
  /** Somebody has come, left or changed: told once for each tick, however many it were */
  private news = false;
  private wish: Wish | null = null;

  constructor(private readonly options: RoomOptions) {}

  /** Somebody has a place here, or had one */
  used = false;
  has(device: Device): boolean { return this.devices.has(device); }
  /** Nobody is connected any more */
  get empty(): boolean { return !this.devices.size; }
  /** So many people are in a match that is not over, and have done something lately */
  get playing(): number {
    const { match } = this.stage;
    return match && !match.winner ? this.places.filter((p) => p.device && this.stage.tick - p.heard < BOT && this.stage.tick - p.changed < IDLE).length : 0;
  }

  receive(device: Device, message: ToServer): void {
    if (message.t === 'hi') { this.sit(device, message); return; }
    const state = this.devices.get(device);
    if (!state) return;
    switch (message.t) {
      case 'in': this.inputs(device, state, message.at, message.inputs); return;
      case 'go': this.go(device, message.wish); return;
      case 'stop': if (this.stage.match && !this.acts.some((a) => a.t === 'stop')) this.acts.push({ t: 'stop' }); return;
      case 'whole': state.asked = true; return;
      case 'ping': device.send({ t: 'pong', n: message.n });
    }
  }
  /** The line is gone. Their places stay for a while. */
  close(device: Device): void {
    if (!this.devices.delete(device)) return;
    for (const p of this.places) if (p.device === device) p.device = null;
    this.news = true;
  }

  /** Sixty times in a second */
  step(): void {
    const { stage } = this, now = stage.tick + 1, inputs: Record<string, number> = {};
    if (this.places.some((p) => !p.device && now - p.heard > FREE)) this.keep((p) => !!p.device || now - p.heard <= FREE);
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
    tick(stage, order);
    const told: ToDevice = { t: 'order', tick: stage.tick, ...order, ...(stage.tick % SECOND ? {} : { sum: sumOf(stage) }) };
    let whole: ToDevice | null = null;
    for (const [device, state] of this.devices) {
      if (state.asked) { state.asked = false; device.send(whole ??= { t: 'whole', stage: write(stage) }); } else device.send(told);
      if (stage.tick % TELL_EARLY || state.early === Infinity) continue;
      device.send({ t: 'early', ticks: state.early });
      state.early = Infinity;
    }
  }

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
  private inputs(device: Device, state: State, at: number, steps: readonly number[][]): void {
    const own = state.seats.map((id) => this.places.find((p) => p.seat.id === id && p.device === device)), { tick: now } = this.stage;
    if (!steps.length || at > now + AHEAD) return;
    // The newest one says how early this device is
    state.early = Math.min(state.early, at + steps.length - 1 - (now + 1));
    steps.forEach((step, i) => own.forEach((p, n) => {
      const input = step[n];
      if (!p || input === undefined) return;
      p.heard = now;
      if (input !== p.said) Object.assign(p, { said: input, changed: now });
      if (at + i > now) { p.waiting.set(at + i, input); return; }
      p.late |= buttonsOf(input) & ~buttonsOf(p.last);
      p.last = input;
    }));
  }
  private sit(device: Device, hi: Hi): void {
    // Without a lobby there is no list: every device speaks for those who sit there
    const { version, seats: all } = hi, group = 'group' in hi ? hi.group : null;
    const { list, keys } = this, known = (id: string): boolean => list.people.includes(id);
    // Whoever left while this device had an older list does not come back with it. They sit down with its next list.
    const seats = group && group.revision < list.revision ? all.filter((s) => known(s.id)) : all;
    // A list only counts from somebody who has been here before and stands in the one before it, as long as there is such a person
    const newer = !!group && group.revision > list.revision && seats.length > 0 && seats.every((s) => group.people.includes(s.id))
      && (seats.some((s) => known(s.id) && keys.has(s.id)) || !this.places.some((p) => known(p.seat.id)));
    // Whoever sat here and does not any more has left, and so has whoever is not in the newest list of the lobby
    const stays = (p: Place): boolean => seats.some((s) => s.id === p.seat.id) || (p.device !== device && (!newer || !group || group.people.includes(p.seat.id)));
    const no = this.against(device, version, seats, this.places.filter(stays));
    if (no) { this.close(device); device.send({ t: 'no', why: no === 'full' && !group ? 'crowded' : no }); return; }
    if (newer && group) this.list = group;
    for (const s of seats) keys.set(s.id, s.key);
    this.keep(stays);
    const before = new Set<Device>();
    for (const seat of seats) {
      const old = this.places.find((p) => p.seat.id === seat.id), taken = this.places.filter((p) => p !== old).map((p) => p.seat.color.toLowerCase());
      const color = taken.includes(seat.color.toLowerCase()) ? this.options.color(taken) : seat.color;
      if (old?.device && old.device !== device) before.add(old.device);
      const place: Place = old ?? { seat, device, waiting: new Map(), last: NOTHING, heard: this.stage.tick, late: 0, said: NOTHING, changed: -Infinity };
      Object.assign(place, { seat: { ...seat, color }, device });
      if (!old) this.places.push(place);
    }
    if (seats.length) this.used = true;
    const state = this.devices.get(device) ?? { early: Infinity, asked: true, seats: [] };
    state.seats = seats.map((s) => s.id);
    this.devices.set(device, state);
    // The same people on another page now: this one would only watch and not know why
    for (const other of before) if (!this.places.some((p) => p.device === other)) { this.devices.delete(other); other.send({ t: 'no', why: 'moved' }); }
    this.news = true;
  }
  /** Why this device cannot sit down, before anything has changed. there: who would sit here besides. */
  private against(device: Device, version: string, seats: readonly Seat[], there: readonly Place[]): 'version' | 'taken' | 'full' | null {
    if (version !== this.options.version) return 'version';
    if (seats.some((s) => (this.keys.get(s.id) ?? s.key) !== s.key)) return 'taken';
    const news = seats.filter((s) => !there.some((p) => p.seat.id === s.id)), strangers = seats.filter((s) => !this.keys.has(s.id));
    if (there.length + news.length > MOST_PEOPLE || this.keys.size + strangers.length > MOST_KNOWN) return 'full';
    const watching = Array.from(this.devices.keys()).filter((d) => d !== device && !this.places.some((p) => p.device === d));
    return !seats.length && watching.length >= MOST_WATCHING ? 'full' : null;
  }
  private keep(stays: (p: Place) => boolean): void {
    const there = this.places.filter(stays);
    if (there.length === this.places.length) return;
    this.places.splice(0, this.places.length, ...there);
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
      const people = this.places.map((p): Member => ({ id: p.seat.id, name: p.seat.name, color: p.seat.color, here: !!p.device })), message: ToDevice = { t: 'room', people };
      for (const device of this.devices.keys()) device.send(message);
    }
    if (!this.places.length) return;
    if (wish && (!match || match.winner)) {
      const { goal, arenas, fill, grade } = wish;
      this.bots = fill;
      this.acts.push({ t: 'start', match: { goal, arenas, seed: this.options.seed() }, people: this.all(), grade });
      return;
    }
    if (!news || !match || match.winner) return;
    const people = this.all();
    // A device that only comes back changes nothing
    if (JSON.stringify(people) !== JSON.stringify(this.stage.people)) this.acts.push({ t: 'people', people });
  }
  /** Not while a match is going on: two may press at the same time */
  private go(device: Device, wish: Wish): void {
    const own = this.places.filter((p) => p.device === device), { match, tick: now } = this.stage;
    if (!own.length || (match && !match.winner)) return;
    this.wish ??= wish;
    for (const p of own) p.changed = now;
  }
}
