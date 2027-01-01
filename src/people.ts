/** Who is there: from the lobby, or whoever has pressed something on this page. And bots. */
import { t } from './i18n';
import type { Lobby } from './lobby';
import { peopleOf, realPad } from './lobby';
import { keepLooks, looksOf } from './ownnames';
import type { Person } from './sim';

export const COLORS = ['#d8402f', '#2f6fd8', '#e5b52c', '#3da35a', '#9a4fd0', '#ef7f2d', '#35b8b8', '#e86aa6'];
export const MOST = 8;

/** For bots as well, when the lobby has given out colours that are close to ours */
const MORE = ['#f2ede0', '#8fcbff', '#a6d93a', '#26262e'];
/** So far apart are two colours that nobody takes for each other in the arena */
const APART = 0.14;

/** Light, and how red and how blue, as eyes see it (OKLab): the same distance looks equally far everywhere */
function seen(color: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function apart(a: string, b: string): number { const [x, y] = [seen(a), seen(b)]; return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); }
/** The first colour that is far from all these, or the farthest one */
export function freeColor(taken: readonly string[]): string {
  const all = [...COLORS, ...MORE].map((color) => ({ color, far: Math.min(...taken.map((o) => apart(color, o))) }));
  return (all.find((c) => c.far >= APART) ?? all.reduce((a, b) => (b.far > a.far ? b : a))).color;
}

/** Bots in colours and with names that nobody else has */
export function withBots(people: readonly Person[], count: number): Person[] {
  const colors = people.map((p) => p.color);
  for (let i = 0; i < count; i++) colors.push(freeColor(colors));
  const names = t().ui.names.filter((n) => !people.some((p) => p.name === n)).reverse();
  return [...people, ...Array.from({ length: count }, (_, i): Person => ({ id: `bot-${i + 1}`, name: names[i % names.length]!, color: colors[people.length + i]!, bot: true }))];
}

export interface Roster {
  /** From the lobby: names and colours are fixed, nobody joins or leaves here */
  readonly fixed: boolean;
  /** Everybody who plays */
  people(): Person[];
  deviceOf(person: string): string | null;
  personOf(device: string): string | null;
  /** Play, but their device is gone */
  missing(): Person[];
  /** The others go on without them, until their device is back */
  without(person: string): void;
  /** Plain data for another page, and back from it */
  keep(): unknown;
  back(kept: unknown): void;
}

/** As they are called in src/input */
const deviceOf = ({ input, person }: Lobby['seats'][number]): string => {
  switch (input) {
    case 'keyboard': return 'keys';
    case 'touch': return 'touch';
    default: return `seat-${person}`;
  }
};
/** Seconds after the last sign of somebody who chooses their figure */
const PATIENCE = 20;
export class LobbyRoster implements Roster {
  readonly fixed = true;
  private readonly out = new Set<string>();
  /** Who is still choosing their figure on the phone that will be their controller: what it looked like last, and for how many seconds */
  private readonly choice = new Map<string, { looks: string; since: number }>();
  /** Whether this one is in the match that goes on: then they stay in it, whatever they choose meanwhile */
  plays: (person: string) => boolean = () => false;
  /** has: a controller this page can see. gone: a phone that says nothing, sooner than the lobby knows it. */
  constructor(private readonly lobby: Lobby, private readonly devices: { has(device: string): boolean; gone(device: string): boolean } = { has: () => false, gone: () => false }) {
    lobby.on('group', () => this.look());
    this.look();
    lobby.on('group', () => this.returns());
  }
  people(): Person[] { return peopleOf(this.lobby).slice(0, MOST).filter((p) => !this.out.has(p.id) && (!this.choice.has(p.id) || this.plays(p.id))); }
  /** They have a place, but nobody can fight there yet */
  choosing(): Person[] { return peopleOf(this.lobby).slice(0, MOST).filter((p) => this.choice.has(p.id) && !this.plays(p.id)); }
  /** Those among them the others should wait for. Not for ever: somebody may have put their phone away. */
  awaited(): Person[] {
    const here = new Set(this.lobby.group.people.filter((p) => p.here).map((p) => p.id));
    return this.choosing().filter((p) => here.has(p.id) && this.choice.get(p.id)!.since < PATIENCE);
  }
  pass(seconds: number): void { for (const c of this.choice.values()) c.since += Math.min(seconds, 0.5); }
  /** Another figure in between is a sign that somebody is still at it */
  private look(): void {
    const { people } = this.lobby.group;
    for (const id of this.choice.keys()) if (!people.some((p) => p.id === id && p.choosing)) this.choice.delete(id);
    for (const { id, choosing, figure, name, here } of people) {
      const looks = `${figure} ${name} ${here}`;
      if (choosing && this.choice.get(id)?.looks !== looks) this.choice.set(id, { looks, since: 0 });
    }
  }
  deviceOf(person: string): string | null {
    const seat = this.lobby.seats.find((s) => s.person === person);
    if (!seat) return null;
    return deviceOf(seat);
  }
  personOf(device: string): string | null {
    return this.lobby.seats.find((s) => deviceOf(s) === device)?.person ?? null;
  }
  missing(): Person[] {
    const there = new Set(this.lobby.group.people.filter((p) => this.there(p)).map((p) => p.id));
    return this.people().filter((p) => !there.has(p.id));
  }
  /** Real controllers that this page has seen. A browser shows one only after something was pressed on it. */
  private readonly known = new Set<string>();
  /** `here` is about their phone. Whoever plays with something else can have it in their pocket, or awake next to an empty battery. */
  private there({ id, here }: Lobby['group']['people'][number]): boolean {
    const seat = this.lobby.seats.find((s) => s.person === id);
    if (!seat) return here;
    if (seat.input !== 'controller') return true;
    const device = deviceOf(seat);
    if (!realPad(seat)) return here && !this.devices.gone(device);
    const has = this.devices.has(device);
    if (has) this.known.add(device);
    return has || (here && !this.known.has(device));
  }
  without(person: string): void { this.out.add(person); }
  /** Whoever the others went on without, and whose phone says something again. The lobby may never have noticed. false: nobody. */
  returns(): boolean {
    const back = this.lobby.group.people.filter((p) => this.out.has(p.id) && this.there(p));
    for (const p of back) this.out.delete(p.id);
    return back.length > 0;
  }
  keep(): unknown { return [...this.out]; }
  back(kept: unknown): void { for (const p of kept as string[]) this.out.add(p); }
}

/** Everybody on their own device. The server knows who is away and lets a bot play for them. */
export class OnlineRoster extends LobbyRoster {
  override missing(): Person[] { return []; }
}

interface Place { person: Person; device: string; out: boolean }
export class PageRoster implements Roster {
  readonly fixed = false;
  private places: Place[] = [];
  private next = 1;
  /** Behind the id of everybody here, as long as there are people at other devices */
  private suffix = '';
  /** Those at other devices */
  others: readonly Person[] = [];
  /** Who of this device is ready, on the page where everybody chooses */
  readonly ready = new Set<string>();
  /** Nobody has touched this device for long, or looks at it. Only others at other devices need to know it. */
  idle = false;
  constructor(private readonly has: (device: string) => boolean) {}

  people(): Person[] { return this.places.filter((p) => !p.out).map((p) => p.person); }
  deviceOf(person: string): string | null { return this.places.find((p) => p.person.id === person)?.device ?? null; }
  personOf(device: string): string | null {
    const here = this.places.filter((p) => !p.out);
    return (here.find((p) => p.device === device) ?? (device === 'keys' ? here.find((p) => p.device.startsWith('keys')) : undefined))?.person.id ?? null;
  }
  /** Online nobody stops the fight because of a controller */
  missing(): Person[] { return this.suffix ? [] : this.places.filter((p) => !p.out && !this.has(p.device)).map((p) => p.person); }
  /** Nobody waits for them */
  gone(person: string): boolean { const device = this.deviceOf(person); return !device || !this.has(device) || (!!this.suffix && this.idle); }
  without(person: string): void { const place = this.places.find((p) => p.person.id === person); if (place) place.out = true; }
  keep(): unknown { return { places: this.places, next: this.next, suffix: this.suffix }; }
  back(kept: unknown): void { Object.assign(this, kept); }

  /** Ids that no other device has, or the simple ones again. Not in the middle of a match. */
  apart(on: boolean): void {
    if (on === !!this.suffix) return;
    this.suffix = on ? `-${Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(16).padStart(2, '0')).join('')}` : '';
    if (!on) this.others = [];
    this.ready.clear();
    for (const { person } of this.places) person.id = person.id.split('-')[0]! + this.suffix;
  }
  /** With a controller somebody gets back what was lost last, whatever number the browser gives it now. others: who fights at the moment, bots as well. false: there is no room. */
  join(device: string, fighting: readonly Person[] = []): boolean {
    const others = [...fighting, ...this.others];
    const lost = device.startsWith('pad-') ? this.places.slice().reverse().find((p) => p.device === device || (p.device.startsWith('pad-') && !this.has(p.device))) : undefined;
    if (lost && (lost.out || lost.device !== device) && (!lost.out || this.people().length < MOST)) { Object.assign(lost, { device, out: false }); return true; }
    if (this.people().length + this.others.length >= MOST) return false;
    // Whoever is out does not keep a colour from others
    if (this.places.length >= MOST) this.places = this.places.filter((p) => !p.out);
    const colors = [...this.places.map((p) => p.person.color), ...others.map((p) => p.color)], bots = others.filter((p) => p.bot), names = this.freeNames();
    // As they were called here the last time, unless somebody else is now
    const again = looksOf(device), near = (c: string): boolean => [...this.people(), ...others].some((p) => apart(p.color, c) < APART);
    const color = again && !near(again.color) ? again.color : COLORS.find((c) => !this.places.some((p) => p.person.color === c) && bots.every((b) => apart(b.color, c) >= APART)) ?? freeColor(colors), name = again && ![...this.people(), ...others].some((p) => p.name === again.name) ? again.name : names.find((n) => !others.some((o) => o.name === n)) ?? names[0]!;
    this.places.push({ person: { id: `p${this.next++}${this.suffix}`, name, color, bot: false }, device, out: false });
    return true;
  }
  leave(person: string): void {
    this.places = this.places.filter((p) => p.person.id !== person);
    this.ready.delete(person);
    const keys = this.places.filter((p) => p.device.startsWith('keys'));
    if (keys.length === 1) keys[0]!.device = 'keys';
  }
  lastAtKeys(): string | null { return this.places.filter((p) => !p.out && p.device.startsWith('keys')).pop()?.person.id ?? null; }
  get keyboards(): number { return this.places.filter((p) => !p.out && p.device.startsWith('keys')).length; }
  /** Two at one keyboard: the first one goes to the left */
  split(): void {
    const first = this.places.find((p) => !p.out && p.device === 'keys');
    if (!first || this.people().length + this.others.length >= MOST) return;
    first.device = 'keys-left';
    this.join('keys-right');
  }
  /** The next colour that nobody has, or the one before */
  recolor(id: string, by: 1 | -1 = 1): void {
    const person = this.of(id);
    if (!person) return;
    const at = COLORS.indexOf(person.color), after = [...COLORS.slice(at + 1), ...COLORS.slice(0, Math.max(0, at))], order = [...(by > 0 ? after : after.reverse()), person.color];
    person.color = order.find((c) => c === person.color || !this.all().some((p) => p.color === c))!;
    this.remember(id);
  }
  /** As the server has it. Nobody has chosen that, so it is not kept. */
  repaint(id: string, color: string): void { const person = this.of(id); if (person && person.color !== color) { person.color = color; this.ready.delete(id); } }
  paint(id: string, color: string): void { const person = this.of(id); if (person) { person.color = color; this.remember(id); } }
  rename(id: string, name: string): void {
    const person = this.of(id);
    if (!person) return;
    person.name = name;
    this.remember(id);
  }
  /** These were here first: whoever is called the same without having chosen it gets another name. true: somebody has. */
  yields(first: readonly { name: string }[]): boolean {
    const same = this.places.filter(({ device, person }) => first.some((o) => o.name === person.name) && looksOf(device)?.name !== person.name);
    for (const { person } of same) person.name = this.nextName(person.name);
    return same.length > 0;
  }
  /** One of our names after this one, that nobody has */
  nextName(now: string): string {
    const names = t().ui.names, at = names.indexOf(now);
    return [...names.slice(at + 1), ...names.slice(0, at + 1)].find((n) => !this.all().some((p) => p.name === n)) ?? now;
  }
  /** Only what somebody has chosen */
  private remember(id: string): void {
    const place = this.places.find((p) => p.person.id === id);
    if (place) keepLooks(place.device, place.person);
  }
  private all(): Person[] { return [...this.places.map((p) => p.person), ...this.others]; }
  private freeNames(): string[] { return t().ui.names.filter((n) => !this.places.some((p) => p.person.name === n)); }
  private of(id: string): Person | undefined { return this.places.find((p) => p.person.id === id)?.person; }
}
