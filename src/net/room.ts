/** The side of the server, without any network: it orders the inputs, says for every tick which ones count, and computes the same stage as everybody. */
import type { Person } from '../sim';
import { sumOf, write } from './copy';
import { MOST_PEOPLE, type Group, type Member, type Seat, type ToDevice, type ToServer, type Wish } from './messages';
import { buttonsOf, createStage, NOTHING, tick, withButtons, type Act, type Order, type Stage } from './stage';

const SECOND = 60;
/** Ticks: without inputs for so long somebody stands still, then a bot plays for them, then their place is free */
const STILL = SECOND / 2, BOT = 10 * SECOND, FREE = 120 * SECOND;
/** Inputs for a time so far ahead are nonsense */
const AHEAD = 2 * SECOND;
const TELL_EARLY = 30;

export interface Device { send(message: ToDevice): void }
interface Place { seat: Seat; device: Device | null; waiting: Map<number, number>; last: number; heard: number; late: number }
interface State { early: number; asked: boolean }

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
  /** The newest list of the lobby that a device has brought */
  private revision = 0;

  constructor(private readonly options: RoomOptions) {}

  /** Somebody has a place here, or had one */
  used = false;
  has(device: Device): boolean { return this.devices.has(device); }
  /** Nobody is connected any more */
  get empty(): boolean { return !this.devices.size; }
  /** So many people are in a match that is not over */
  get playing(): number {
    const { match } = this.stage;
    return match && !match.winner ? this.places.filter((p) => p.device && this.stage.tick - p.heard < BOT).length : 0;
  }

  receive(device: Device, message: ToServer): void {
    if (message.t === 'hi') { this.sit(device, message.version, message.seats, message.group); return; }
    const state = this.devices.get(device);
    if (!state) return;
    switch (message.t) {
      case 'in': this.inputs(device, state, message.at, message.inputs); return;
      case 'go': this.go(message.wish); return;
      case 'stop': if (this.stage.match) this.acts.push({ t: 'stop' }); return;
      case 'whole': state.asked = true; return;
      case 'ping': device.send({ t: 'pong', n: message.n });
    }
  }
  /** The line is gone. Their places stay for a while. */
  close(device: Device): void {
    if (!this.devices.delete(device)) return;
    for (const p of this.places) if (p.device === device) p.device = null;
    this.tellRoom();
  }

  /** Sixty times in a second */
  step(): void {
    const { stage } = this, now = stage.tick + 1, inputs: Record<string, number> = {};
    for (const p of this.places) {
      const input = this.inputFor(p, now);
      if ((stage.inputs[p.seat.id] ?? NOTHING) !== input) inputs[p.seat.id] = input;
      const silent = now - p.heard;
      if (silent === BOT) this.acts.push({ t: 'away', person: p.seat.id, on: true });
      if (silent <= STILL && stage.away.includes(p.seat.id)) this.acts.push({ t: 'away', person: p.seat.id, on: false });
    }
    if (this.places.some((p) => !p.device && now - p.heard > FREE)) this.keep((p) => !!p.device || now - p.heard <= FREE);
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
    const own = this.places.filter((p) => p.device === device), { tick: now } = this.stage;
    if (!steps.length || at > now + AHEAD) return;
    // The newest one says how early this device is
    state.early = Math.min(state.early, at + steps.length - 1 - (now + 1));
    steps.forEach((step, i) => own.forEach((p, n) => {
      const input = step[n];
      if (input === undefined) return;
      p.heard = now;
      if (at + i > now) { p.waiting.set(at + i, input); return; }
      p.late |= buttonsOf(input) & ~buttonsOf(p.last);
      p.last = input;
    }));
  }
  private sit(device: Device, version: string, seats: readonly Seat[], group: Group): void {
    if (version !== this.options.version) { device.send({ t: 'no', why: 'version' }); return; }
    // Whoever sat here and does not any more has left, and so has whoever is not in the newest list of the lobby
    const newer = group.revision > this.revision;
    if (newer) this.revision = group.revision;
    this.keep((p) => seats.some((s) => s.id === p.seat.id) || (p.device !== device && (!newer || group.people.includes(p.seat.id))));
    const news = seats.filter((s) => !this.places.some((p) => p.seat.id === s.id));
    if (seats.some((s) => this.places.some((p) => p.seat.id === s.id && p.seat.key !== s.key))) { device.send({ t: 'no', why: 'taken' }); return; }
    if (this.places.length + news.length > MOST_PEOPLE) { device.send({ t: 'no', why: 'full' }); return; }
    const mine = seats.map((seat): Place => {
      const old = this.places.find((p) => p.seat.id === seat.id), taken = this.places.filter((p) => p !== old).map((p) => p.seat.color.toLowerCase());
      const color = taken.includes(seat.color.toLowerCase()) ? this.options.color(taken) : seat.color, place = old ?? { seat, device, waiting: new Map(), last: NOTHING, heard: this.stage.tick, late: 0 };
      Object.assign(place, { seat: { ...seat, color }, device });
      if (!old) this.places.push(place);
      return place;
    });
    // The inputs of a device come in the order of its seats
    const rest = this.places.filter((p) => !mine.includes(p));
    this.places.splice(0, this.places.length, ...rest, ...mine);
    if (mine.length) this.used = true;
    if (!this.devices.has(device)) this.devices.set(device, { early: Infinity, asked: true });
    this.changed();
  }
  private keep(stays: (p: Place) => boolean): void {
    const there = this.places.filter(stays);
    if (there.length === this.places.length) return;
    this.places.splice(0, this.places.length, ...there);
    this.changed();
  }
  private people(): Person[] { return this.places.map(({ seat: { id, name, color } }) => ({ id, name, color, bot: false })); }
  private all(): Person[] {
    const people = this.people();
    return people.length ? this.options.fill(people, Math.max(0, Math.min(MOST_PEOPLE, Math.max(2, this.bots)) - people.length)) : [];
  }
  private changed(): void {
    const { match } = this.stage;
    this.tellRoom();
    if (!match || match.winner || !this.places.length) return;
    const people = this.all();
    // A device that only comes back changes nothing
    if (JSON.stringify(people) !== JSON.stringify(this.stage.people)) this.acts.push({ t: 'people', people });
  }
  private tellRoom(): void {
    const people = this.places.map((p): Member => ({ id: p.seat.id, name: p.seat.name, color: p.seat.color, here: !!p.device }));
    for (const device of this.devices.keys()) device.send({ t: 'room', people });
  }
  /** Not while a match is going on: two may press at the same time */
  private go({ goal, arenas, fill, grade }: Wish): void {
    const { match } = this.stage;
    if ((match && !match.winner) || this.acts.some((a) => a.t === 'start')) return;
    this.bots = fill;
    this.acts.push({ t: 'start', match: { goal, arenas, seed: this.options.seed() }, people: this.all(), grade });
  }
}
