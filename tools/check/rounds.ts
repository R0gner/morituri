/**
 * How restless a fight looks: many rounds nobody has chosen, and what is found in them, for each minute of fight. The plays in tests/plays/
 * are the ones that were repaired. `npm run rounds`, tools/rounds.mjs plays it in several threads.
 *
 * Every row of chance is a match of its own: two, four or eight, a level of the computer players, an arena, and in every fourth one a
 * person who does everything without a plan. Once that one is dead time goes twice as quick, as at home.
 */
import type { Finding, Recording } from 'couchgames-check/check';
import { check } from 'couchgames-check/check';
import { numbers, type Fighter, type GameEvent } from '../../src/sim';
import type { Stage } from '../../src/net/stage';
import subject, { chosen, type Said } from './adapter';

export interface Options { rows: number; from: number; steps: number; rates: number[]; threads: number; list: boolean }
export function optionsOf(args: readonly string[]): Options {
  const of = (name: string, otherwise: string): string => { const i = args.indexOf(`--${name}`); return i < 0 ? otherwise : args[i + 1] ?? otherwise; };
  return { rows: +of('rows', '40'), from: +of('from', '1'), steps: +of('steps', '1500'), rates: of('rates', '60,144').split(',').map(Number), threads: +of('threads', '4'), list: args.includes('--list') };
}

export interface Job { row: number; steps: number; rates: number[] }
export const jobsOf = ({ rows, from, steps, rates }: Options): Job[] => Array.from({ length: rows }, (_, i) => ({ row: from + i, steps, rates }));
export function playOf({ row, steps }: Job): Recording<Said> {
  const { setup, input } = chosen(row), inputs: [number, Said][] = [];
  for (let step = 0; setup.people && step < steps; step++) { const said = input(step); if (said) inputs.push([step, said]); }
  return { game: 'morituri', version: '', seed: row, steps, setup, inputs };
}

/** One of them in one step, and what happened to them just now */
interface Moment { fighters: Pick<Fighter, 'state' | 'time' | 'phase'>[]; events: GameEvent[]; fights: boolean; wide: number }
async function movesOf(play: Recording<Said>): Promise<Moment[]> {
  const it = await subject.begin({ seed: play.seed, setup: play.setup, pictures: false }), all: Moment[] = [];
  let next = 0;
  for (let step = 0; step < play.steps; step++) {
    for (; play.inputs[next]?.[0] === step; next++) it.input?.(play.inputs[next]![1]);
    it.step();
    const { world } = it.state() as Stage;
    all.push(world ? { fighters: world.fighters.map(({ state, time, phase }) => ({ state, time, phase })), events: structuredClone(world.events), fights: world.phase !== 'rise', wide: world.arena.width } : { fighters: [], events: [], fights: false, wide: numbers.LARGE.width });
  }
  it.end?.();
  return all;
}

/** What somebody has a part in, and in which one */
const has = (e: GameEvent, who: number, ...as: string[]): boolean => as.some((name) => (e as unknown as Record<string, unknown>)[name] === who);
/** Steps before and after it in which something counts as its reason */
const BEFORE = 24, AFTER = 9;
/** The first one that fits */
const CAUSES: readonly (readonly [string, (who: number, all: readonly Moment[], states: ReadonlySet<string>, thing: string) => boolean])[] = [
  ['the last kill, seen slowly', (_, all) => all.some(({ events }) => events.some((e) => e.type === 'roundOver'))],
  ['two weapons meet', (who, all) => all.some(({ events }) => events.some((e) => e.type === 'clash' && has(e, who, 'a', 'b')))],
  ['punches somebody, or is punched', (_, __, states) => states.has('pin') || states.has('pinned')],
  ['in a roll', (_, __, states) => states.has('roll')],
  ['a blow meets a shield', (who, all) => all.some(({ events }) => events.some((e) => e.type === 'block' && has(e, who, 'by', 'who')))],
  ['is struck', (who, all) => all.some(({ events }) => events.some((e) => e.type === 'hit' && has(e, who, 'who')))],
  ['their blow meets somebody', (who, all) => all.some(({ events }) => events.some((e) => e.type === 'hit' && !e.thrown && has(e, who, 'by')))],
  ['a throw', (_, __, states) => states.has('throw')],
  ['a blow into the air', (_, __, states) => states.has('strike')],
  ['a shield is raised or lowered', (_, __, states) => states.has('raise')],
  ['lies, falls or gets up', (_, __, states) => ['down', 'getup', 'missed', 'jump', 'dead'].some((s) => states.has(s))],
  ['stands or walks', () => true],
];
function causeOf(f: Finding, moves: readonly Moment[]): string {
  const [, who] = /(?:head|chest|hand) (\d)/.exec(f.thing) ?? [];
  if (who === undefined) return 'what lies or flies';
  if (f.rule === 'outside') return 'a head outside of the picture';
  const near = moves.slice(Math.max(0, f.step - BEFORE), f.step + AFTER), at = moves.slice(Math.max(0, f.step - 9), f.step + 5), states = new Set(at.map(({ fighters }) => fighters[+who]?.state ?? ''));
  return CAUSES.find(([, fits]) => fits(+who, near, states, f.thing))![0];
}

export interface Seen { row: number; step: number; what: string; cause: string; much: number; unit: string; long: number; pixels: number; rates: number[] }
export interface Result { row: number; seconds: number; found: Seen[] }
export async function playJob(job: Job): Promise<Result> {
  const play = playOf(job), moves = await movesOf(play), { findings } = await check({ ...subject, plays: { [job.row]: play } }, { rates: job.rates });
  return {
    row: job.row, seconds: moves.filter(({ fights }) => fights).length * numbers.STEP,
    found: findings.filter((f) => f.rule !== 'unused-exception').map((f) => {
      const turns = f.unit === 'degrees', wide = moves[f.step]?.wide ?? numbers.LARGE.width, size = f.kind === 'thing' ? 0.8 : f.kind === 'hand' ? 1 : 0.3;
      // Of a turn: how far something so long goes at its end
      const metres = turns ? size * Math.min(2, (f.worst * Math.PI) / 180) : f.unit ? 0 : f.worst;
      return { row: job.row, step: f.step, what: `${f.rule} ${f.thing}`, cause: causeOf(f, moves), much: turns ? f.worst : f.unit ? f.worst : f.worst * 100, unit: turns ? 'degrees' : f.unit || 'cm', long: (f.until - f.step) * numbers.STEP, pixels: (metres / wide) * 1920, rates: f.rates };
    }),
  };
}

/**
 * What is left: 120 findings in rows 1 to 200, 1.7 for each minute, where there were 11.3. More than half are smaller than 6 pixels.
 * Whoever repairs one takes it out. [what, findings, pixels at most, why it is still there]
 */
export const KNOWN: readonly (readonly [string, number, number, string])[] = [
  ['a shield goes a little back and forth', 38, 14, 'mostly several movements right after each other, each of them meant: back from a blow, out of the way of a blade, raised'],
  ['a weapon goes a little back and forth', 29, 12, 'no single cause. The greatsword is in it: smoothing its first arm made the second hand take hold in another way and jump'],
  ['head or chest go a little back and forth', 19, 9, 'mostly a bot that stands just where it wants to be and goes a step forward and a step back. That is up to `bot.ts`, and would change the balance'],
  ['what lies or flies turns a little back and forth', 9, 10, 'not looked into'],
  ['the head goes along with a blow', 7, 27, 'mostly a fist or a shield: the lunge itself, two steps long. Slower it would not be hard'],
  ['a shield is raised', 4, 41, 'it is up within 70 ms, because it stops a blow from then on'],
  ['a punch with a shield', 4, 36, 'the punch itself'],
  ['the last kill while a hand is quick', 4, 70, 'time gets eight times slower from one picture to the next'],
  ['somebody rolls out of lying, or is struck as they begin', 4, 57, 'the roll turns them half around, and the blow stops them there'],
  ['a spear in the hand of somebody who is struck', 2, 13, 'not looked into'],
];

const table = (rows: readonly (readonly string[])[]): string => { const wide = rows[0]!.map((_, i) => Math.max(...rows.map((r) => r[i]!.length))); return rows.map((r) => r.map((c, i) => (i ? c.padStart(wide[i]!) : c.padEnd(wide[i]!))).join('  ').trimEnd()).join('\n'); };
/** A jump in one place shows at head, chest and both hands: whoever looks sees one of them */
export const momentsOf = (found: readonly Seen[]): Seen[] => found.slice().sort((a, b) => b.pixels - a.pixels).reduce<Seen[]>((all, f) => { const who = (s: Seen): string => s.what.replace(/.*?(\d).*/, '$1'); if (!all.some((o) => o.row === f.row && who(o) === who(f) && o.cause === f.cause && Math.abs(o.step - f.step) < 15)) all.push(f); return all; }, []);
export function report(options: Options, results: readonly Result[]): string {
  const minutes = results.reduce((sum, r) => sum + r.seconds, 0) / 60, all = results.flatMap((r) => r.found), moments = momentsOf(all), causes = [...new Set(all.map((f) => f.cause))].map((cause) => ({ cause, found: all.filter((f) => f.cause === cause), seen: moments.filter((f) => f.cause === cause) }));
  const per = (n: number): string => (n / minutes).toFixed(2), middle = (list: number[]): number => list.sort((a, b) => a - b)[list.length >> 1] ?? 0, weight = (found: readonly Seen[]): number => found.reduce((sum, f) => sum + f.pixels, 0);
  const rows = causes.sort((a, b) => weight(b.seen) - weight(a.seen)).map(({ cause, found, seen }) => [cause, per(found.length), per(seen.length), middle(seen.map((f) => f.pixels)).toFixed(0), Math.max(...seen.map((f) => f.pixels)).toFixed(0), middle(seen.map((f) => f.long * 1000)).toFixed(0)]);
  const line = (f: Seen): string[] => [`row ${f.row} step ${f.step}: ${f.what}`, `${f.much.toFixed(1)} ${f.unit}`, `${(f.long * 1000).toFixed(0)} ms`, `${f.pixels.toFixed(0)} px`, `at ${f.rates.join(', ')}`, f.cause];
  return [
    `${results.length} rows, ${minutes.toFixed(1)} minutes of fight. Pixels of a picture 1920 wide, seen from above`,
    '', table([['cause, the most to see first', 'findings/min', 'moments/min', 'px, middle', 'px, most', 'ms'], ...rows, ['all', per(all.length), per(moments.length), middle(moments.map((f) => f.pixels)).toFixed(0), Math.max(0, ...moments.map((f) => f.pixels)).toFixed(0), '']]),
    '', table((options.list ? all.slice().sort((a, b) => a.row - b.row || a.step - b.step) : moments.slice(0, 15)).map(line)),
  ].join('\n');
}
