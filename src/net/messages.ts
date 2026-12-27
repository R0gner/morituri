/** What travels. Texts in JSON over a WebSocket: they arrive in order or not at all. */
import { cleanName } from '../names';
import type { Grade, MatchOptions, Person } from '../sim';
import { isCode } from './codes';
import { isPacked, type Act } from './stage';

export const MOST_PEOPLE = 8;

/** Somebody who sits at a device. key: secret, whoever has it gets this place back. */
export interface Seat { id: string; key: string; name: string; color: string }
export interface Wish { goal: MatchOptions['goal']; arenas: string[]; fill: number; grade: Grade }
/** Who is in the group of the lobby, as this device knows it. The highest revision is right. */
export interface Group { revision: number; people: string[] }
/** here: their device is connected */
export interface Member extends Omit<Person, 'bot'> { here: boolean }

/** Where they want to sit. room: the visit of a lobby. code: a room without a lobby, '' for a new one. again: they have been in there, so if it is gone it is opened again with the same code. */
export type Where = { room: string; group: Group } | { code: string; again: boolean };
export type Hi = { t: 'hi'; version: string; seats: Seat[] } & Where;

export type ToServer =
  /** At the beginning, and whenever who sits here has changed */
  | Hi
  /** Somebody at this device does something, also in a menu. At most once a minute, and it does not count as playing. */
  | { t: 'here' }
  /** Inputs of all who sit here, in the order of the seats: for tick `at`, and those after it */
  | { t: 'in'; at: number; inputs: number[][] }
  | { t: 'go'; wish: Wish }
  /** Enough of this match */
  | { t: 'stop' }
  /** The sum was another one: the whole stage, please */
  | { t: 'whole' }
  | { t: 'ping'; n: number };

/** moved: the same people sit at another page now */
export type No = 'full' | 'taken' | 'moved' | 'version' | 'broken' | NoRoom;
/** Only rooms with a code. unknown: there is none with it. crowded: all places are taken. closed: nobody has done anything for long. tries: too many wrong codes. */
export type NoRoom = 'unknown' | 'crowded' | 'closed' | 'tries';

export type ToDevice =
  /** Everything as it is after a tick. Orders go on from there. */
  | { t: 'whole'; stage: string }
  | { t: 'order'; tick: number; inputs?: Record<string, number>; acts?: Act[]; sum?: number }
  /** The code of the room this device sits in now */
  | { t: 'code'; code: string }
  /** Who is in the room */
  | { t: 'room'; people: Member[] }
  /** So many ticks before they were needed the inputs of this device came at least, lately. Below 0: too late. */
  | { t: 'early'; ticks: number }
  | { t: 'pong'; n: number }
  | { t: 'no'; why: No };

const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= most;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
const list = <T>(v: unknown, most: number, check: (one: unknown) => T | null): T[] | null => {
  if (!Array.isArray(v) || v.length > most) return null;
  const out = v.map(check);
  return out.some((one) => one === null) ? null : out as T[];
};

const isId = (v: unknown): v is string => isText(v, 80) && !v.startsWith('bot-') && !(v in Object.prototype);
function groupOf(v: unknown): Group | null {
  if (!isObject(v) || !isWhole(v['revision'], 0, Number.MAX_SAFE_INTEGER)) return null;
  const people = list(v['people'], 50, (one) => (isId(one) ? one : null));
  return people && { revision: v['revision'], people };
}
const seatOf = (v: unknown): Seat | null =>
  (isObject(v) && isId(v['id']) && isText(v['key'], 200) && isText(v['name'], 40) && typeof v['color'] === 'string' && /^#[\da-f]{6}$/i.test(v['color'])
    ? { id: v['id'], key: v['key'], name: v['name'], color: v['color'] } : null);
/** A name that somebody has typed on a page of ours. The lobby looks after its own. */
const typedSeat = (v: unknown): Seat | null => { const seat = seatOf(v), name = seat && cleanName(seat.name); return seat && name ? { ...seat, name } : null; };
function hiOf(v: Record<string, unknown>): Hi | null {
  const { version, room, code, again } = v, open = code !== undefined, seats = list(v['seats'], MOST_PEOPLE, open ? typedSeat : seatOf);
  if (!seats || new Set(seats.map((s) => s.id)).size !== seats.length || !isText(version, 80)) return null;
  if (open) return room === undefined && typeof code === 'string' && (code === '' || isCode(code)) && typeof again === 'boolean' ? { t: 'hi', version, code, again, seats } : null;
  const group = groupOf(v['group']);
  return group && isText(room, 200) ? { t: 'hi', version, room, seats, group } : null;
}
function wishOf(v: unknown, arenas: readonly string[]): Wish | null {
  if (!isObject(v) || !isObject(v['goal'])) return null;
  const { kind, rounds } = v['goal'], { fill, grade } = v, chosen = list(v['arenas'], 50, (a) => (arenas.includes(a as string) ? a as string : null));
  if ((kind !== 'first' && kind !== 'fixed') || !isWhole(rounds, 1, 50) || !isWhole(fill, 0, MOST_PEOPLE) || !chosen?.length) return null;
  if (grade !== 'easy' && grade !== 'middle' && grade !== 'hard') return null;
  return { goal: { kind, rounds }, arenas: chosen, fill, grade };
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
      const inputs = list(v['inputs'], 60, (step) => list(step, MOST_PEOPLE, (one) => (isPacked(one) ? one : null)));
      return inputs && isWhole(v['at'], 0, Number.MAX_SAFE_INTEGER) ? { t: 'in', at: v['at'], inputs } : null;
    }
    case 'go': { const wish = wishOf(v['wish'], arenas); return wish && { t: 'go', wish }; }
    case 'stop': return { t: 'stop' };
    case 'whole': return { t: 'whole' };
    case 'ping': return isWhole(v['n'], 0, Number.MAX_SAFE_INTEGER) ? { t: 'ping', n: v['n'] } : null;
    default: return null;
  }
}
