/** What travels, between a device and whoever puts the inputs in order: the server or the page of one of them. Texts in JSON. */
import { cleanName } from '../names';
import type { Grade, MatchOptions, Person } from '../sim';
import { isPacked, type Act, type Order } from './stage';

export const MOST_PEOPLE = 8;
/** So many of the last orders are kept, a second and a half: whoever has missed fewer hears of everything that has happened */
export const MOST_ORDERS = 90;

/** Somebody who sits at a device. key: secret, whoever has it gets this place back. */
/** ready, gone: on the page where everybody chooses, in a room without a lobby. gone: nobody waits for them. */
export interface Seat { id: string; key: string; name: string; color: string; ready?: true; gone?: true }
/** all: only if everybody is ready. Somebody may have taken it back in the same moment. */
export interface Wish { goal: MatchOptions['goal']; arenas: string[]; fill: number; grade: Grade; all?: true }
/** Who is in the group of the lobby, as this device knows it. The highest revision is right. */
export interface Group { revision: number; people: string[] }
/** here: their device is connected */
export interface Member extends Omit<Person, 'bot'> { here: boolean; ready?: true; gone?: true }

/** group: only in the visit of a lobby. Without one everybody speaks for their own device. */
export interface Hi { t: 'hi'; seats: Seat[]; group?: Group }
/** Somebody else puts the inputs in order now, or the line was gone: up to which tick this device knows everything, and the last orders
 * of that, because it may know more than what the new one has begun with. Then all its inputs that nobody has said anything about. */
export interface Have { t: 'have'; tick: number; orders: Order[]; at: number; inputs: number[][] }

export type ToServer =
  /** At the beginning, and whenever who sits here has changed */
  | Hi
  /** Somebody at this device does something, also in a menu. At most once a minute, and it does not count as playing. */
  | { t: 'here' }
  /** Inputs of all who sit here, in the order of the seats: for tick `at`, and those after it. Quick: the last ones are said again with the next. */
  | { t: 'in'; at: number; inputs: number[][] }
  | { t: 'go'; wish: Wish }
  /** Enough of this match */
  | { t: 'stop' }
  /** The sum was another one: the whole stage, please */
  | { t: 'whole' }
  | Have;

/** moved: the same people sit at another page now. crowded: all places are taken, in a room with a code. */
export type No = 'full' | 'taken' | 'moved' | 'crowded';

export type ToDevice =
  /** Everything as it is after a tick. Orders go on from there. */
  | { t: 'whole'; stage: string }
  | { t: 'order'; tick: number; inputs?: Record<string, number>; acts?: Act[]; sum?: number }
  /** Say what you have. Nothing else comes until then. */
  | { t: 'have' }
  /** What was missing, from this tick on */
  | { t: 'orders'; from: number; orders: Order[] }
  /** Who is in the room */
  | { t: 'room'; people: Member[] }
  /** So many ticks before they were needed the inputs of this device came at least, lately. Below 0: too late. */
  | { t: 'early'; ticks: number }
  | { t: 'no'; why: No };

/** One message has 16 KB at most, and the stage of eight people may be longer: then it comes in parts, in order. Letters of a name may need three bytes. */
const PART = 5000;
export function parts(message: ToDevice): string[] {
  const text = JSON.stringify(message);
  if (text.length <= PART) return [text];
  const out: string[] = [];
  for (let from = 0, to = 0; from < text.length; from = to) {
    to = Math.min(text.length, from + PART);
    // Not between the two halves of one letter
    if (/[\ud800-\udbff]/.test(text[to - 1]!)) to--;
    out.push(`${to < text.length ? '+' : '.'}${text.slice(from, to)}`);
  }
  return out;
}
/** Puts them together again */
export class Joined {
  private text = '';
  clear(): void { this.text = ''; }
  /** null: there is more to come */
  add(part: string): ToDevice | null {
    if (part.startsWith('{')) { this.text = ''; return JSON.parse(part) as ToDevice; }
    this.text += part.slice(1);
    if (part.startsWith('+')) return null;
    const { text } = this;
    this.text = '';
    return JSON.parse(text) as ToDevice;
  }
}

const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= most;
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isWhole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
export const list = <T>(v: unknown, most: number, check: (one: unknown) => T | null): T[] | null => {
  if (!Array.isArray(v) || v.length > most) return null;
  const out = v.map(check);
  return out.some((one) => one === null) ? null : out as T[];
};

export const isId = (v: unknown): v is string => isText(v, 80) && !v.startsWith('bot-') && !(v in Object.prototype);
export function groupOf(v: unknown): Group | null {
  if (!isObject(v) || !isWhole(v['revision'], 0, Number.MAX_SAFE_INTEGER)) return null;
  const people = list(v['people'], 50, (one) => (isId(one) ? one : null));
  return people && { revision: v['revision'], people };
}
const isColor = (v: unknown): v is string => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);
export const seatOf = (v: unknown): Seat | null =>
  (isObject(v) && isId(v['id']) && isText(v['key'], 200) && isText(v['name'], 40) && isColor(v['color'])
    ? { id: v['id'], key: v['key'], name: v['name'], color: v['color'], ...(v['ready'] === true && { ready: true }), ...(v['gone'] === true && { gone: true }) } : null);
/** A name that somebody has typed on a page of ours. The lobby looks after its own. */
const typedSeat = (v: unknown): Seat | null => { const seat = seatOf(v), name = seat && cleanName(seat.name); return seat && name ? { ...seat, name } : null; };
function hiOf(v: Record<string, unknown>): Hi | null {
  const open = v['group'] === undefined, seats = list(v['seats'], MOST_PEOPLE, open ? typedSeat : seatOf);
  if (!seats || new Set(seats.map((s) => s.id)).size !== seats.length) return null;
  if (open) return { t: 'hi', seats };
  const group = groupOf(v['group']);
  return group && { t: 'hi', seats, group };
}
const stepsOf = (v: unknown): number[][] | null => list(v, 60, (step) => list(step, MOST_PEOPLE, (one) => (isPacked(one) ? one : null)));
const isPerson = (v: unknown): v is string => isText(v, 80) && !(v in Object.prototype);
const personOf = (v: unknown): Person | null =>
  (isObject(v) && isPerson(v['id']) && isText(v['name'], 40) && isColor(v['color']) && typeof v['bot'] === 'boolean' ? { id: v['id'], name: v['name'], color: v['color'], bot: v['bot'] } : null);
export const peopleOf = (v: unknown): Person[] | null => list(v, MOST_PEOPLE, personOf);
function actOf(v: unknown, arenas: readonly string[]): Act | null {
  if (!isObject(v)) return null;
  const { t, person, on } = v;
  switch (t) {
    case 'start': {
      const people = peopleOf(v['people']), { match } = v, wish = isObject(match) ? wishOf({ goal: match['goal'], arenas: match['arenas'], fill: 0, grade: v['grade'] }, arenas) : null;
      return people?.length && wish && isObject(match) && isWhole(match['seed'], 0, 0x7fffffff) ? { t, match: { goal: wish.goal, arenas: wish.arenas, seed: match['seed'] }, people, grade: wish.grade } : null;
    }
    case 'people': { const people = peopleOf(v['people']); return people && { t, people }; }
    case 'away': return isPerson(person) && typeof on === 'boolean' ? { t, person, on } : null;
    case 'stop': return { t };
    default: return null;
  }
}
/** What another device says that has been decided. The rules can do something with it, whether it counts is for the room to say. */
export function orderOf(v: unknown, arenas: readonly string[]): Order | null {
  if (!isObject(v)) return null;
  const acts = v['acts'] === undefined ? undefined : list(v['acts'], 50, (a) => actOf(a, arenas)), { inputs } = v;
  if (acts === null) return null;
  if (inputs !== undefined && !(isObject(inputs) && Object.entries(inputs).every(([id, one]) => isPerson(id) && isPacked(one)))) return null;
  return { ...(inputs && { inputs: inputs as Record<string, number> }), ...(acts && { acts }) };
}
export function wishOf(v: unknown, arenas: readonly string[]): Wish | null {
  if (!isObject(v) || !isObject(v['goal'])) return null;
  const { kind, rounds } = v['goal'], { fill, grade } = v, chosen = list(v['arenas'], 50, (a) => (arenas.includes(a as string) ? a as string : null));
  if ((kind !== 'first' && kind !== 'fixed') || !isWhole(rounds, 1, 50) || !isWhole(fill, 0, MOST_PEOPLE) || !chosen?.length) return null;
  if (grade !== 'easy' && grade !== 'middle' && grade !== 'hard') return null;
  return { goal: { kind, rounds }, arenas: chosen, fill, grade, ...(v['all'] === true && { all: true }) };
}
/** What comes in is used only after it went through here. null: nothing of ours. */
export function toServer(text: string, arenas: readonly string[]): ToServer | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isObject(v)) return null;
  switch (v['t']) {
    case 'hi': return hiOf(v);
    case 'here': return { t: 'here' };
    case 'in': {
      const inputs = stepsOf(v['inputs']);
      return inputs && isWhole(v['at'], 0, Number.MAX_SAFE_INTEGER) ? { t: 'in', at: v['at'], inputs } : null;
    }
    case 'go': { const wish = wishOf(v['wish'], arenas); return wish && { t: 'go', wish }; }
    case 'stop': return { t: 'stop' };
    case 'whole': return { t: 'whole' };
    case 'have': {
      const { tick, at } = v, orders = list(v['orders'], MOST_ORDERS, (o) => orderOf(o, arenas)), inputs = stepsOf(v['inputs']);
      return orders && inputs && isWhole(tick, orders.length, Number.MAX_SAFE_INTEGER) && isWhole(at, 0, Number.MAX_SAFE_INTEGER) ? { t: 'have', tick, orders, at, inputs } : null;
    }
    default: return null;
  }
}
