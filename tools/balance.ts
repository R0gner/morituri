/** Bots play many rounds, and this counts: how long they take, what kills, which weapon wins. tools/balance.mjs starts it. */
import { ARENAS, arenaOf, botInput, createBrain, createRng, createWorld, shapeOf, stepWorld, WEAPONS, WEAPON_KINDS, type Brain, type Fighter, type Grade, type WeaponKind, type World } from '../src/sim';

import { beginnerInput, createBeginner } from './beginner';
import { createTurtle, turtleInput } from './turtle';
import { feelJobs, feelRows, playFeel, type FeelJob, type FeelResult } from './feel';

export interface Options { feel: boolean; turtle: boolean; beginner: boolean; rounds: number; people: number[]; grades: Grade[]; threads: number; seed: number; arenas: string[]; duels: boolean; only: boolean; shape: number }
const GRADES: readonly Grade[] = ['easy', 'middle', 'hard'];

export function optionsOf(args: readonly string[]): Options {
  const read = (name: string, other: string): string => { const i = args.indexOf(`--${name}`); return i < 0 ? other : args[i + 1]!; };
  return {
    feel: args.includes('--feel'), turtle: args.includes('--turtle'), beginner: args.includes('--beginner'), rounds: Number(read('rounds', '2000')), people: read('people', '2,4,8').split(',').map(Number), grades: read('grades', GRADES.join(',')).split(',') as Grade[],
    threads: Number(read('threads', '4')), seed: Number(read('seed', '1')), arenas: read('arenas', ARENAS.map((a) => a.id).join(',')).split(','), duels: !args.includes('--no-duels'), only: args.includes('--only-duels'),
    // Width by height, 4:3 for example, as in a window like that. 16:9 is what everybody has online.
    shape: ((of) => shapeOf(of[0]!, of[1] ?? 1))(read('shape', '16:9').split(':').map(Number)),
  };
}

/** What both begin a duel with that only asks which weapon is better */
const SETS = {
  sword: ['sword'], spear: ['spear'], axe: ['axe'], greatsword: ['greatsword'], halberd: ['halberd'], longSpear: ['longSpear'],
  'sword + round': ['sword', 'roundShield'], 'spear + round': ['spear', 'roundShield'], 'axe + round': ['axe', 'roundShield'], 'sword + large': ['sword', 'largeShield'],
} as const satisfies Record<string, readonly WeaponKind[]>;
type SetName = keyof typeof SETS;
const SET_NAMES = Object.keys(SETS) as SetName[];

/** beginner: the first one is no bot but somebody on their first evening */
export interface Job { beginner?: boolean; turtle?: boolean; id: number; from: number; count: number; seed: number; arenas: string[]; people: number; grades: Grade[]; sets: [SetName, SetName] | null; shape?: number }
type Count = Record<string, number>;
export interface Result { id: number; people: number; name: string; seconds: number[]; waits: number[]; lives: number[]; arena: string; nobody: number; kills: Count; events: Count; picked: Count; held: Count; victims: Count; heldWon: Count; expected: Count; won: Count; played: Count; sets: [SetName, SetName] | null; turtle: boolean }

const PIECE = 20;
/** With these somebody hides */
const HIDES: readonly SetName[] = ['sword + round', 'sword + large'];
/** A stone from the stands has decided a round if the last one to die still suffered from it, or had only been free for so many seconds */
const DECIDES = 0.5;
const SUFFERS: readonly string[] = ['stagger', 'down', 'missed', 'getup', 'pinned'];
export function jobsOf(options: Options): Job[] | FeelJob[] {
  const jobs = roundsOf(options);
  for (const job of jobs) if (!('scene' in job)) job.shape = options.shape;
  return jobs;
}
function roundsOf({ feel, turtle, beginner, rounds, people, grades, seed, arenas, duels, only }: Options): Job[] | FeelJob[] {
  if (feel) return feelJobs(rounds, grades, seed);
  const jobs: Job[] = [], add = (count: number, more: Pick<Job, 'people' | 'grades' | 'sets'>): void => {
    for (let from = 0; from < count; from += PIECE) jobs.push({ id: jobs.length, from, count: Math.min(PIECE, count - from), seed, arenas, ...more });
  };
  // The first set is that of whoever hides, and half of the rounds a hard bot has it instead
  if (turtle) { for (const mine of HIDES) for (const b of SET_NAMES) for (const hides of [true, false]) { const from = jobs.length; add(Math.ceil(rounds / HIDES.length / SET_NAMES.length / 2), { people: 2, grades: ['hard'], sets: [mine, b] }); for (const j of jobs.slice(from)) j.turtle = hides; } return jobs; }
  if (beginner) {
    for (const g of grades) for (const arena of arenas) for (let from = 0, most = Math.ceil(rounds / grades.length / arenas.length); from < most; from += PIECE) {
      jobs.push({ id: jobs.length, from, count: Math.min(PIECE, most - from), seed, arenas: [arena], people: people.length === 1 ? people[0]! : 4, grades: [g], sets: null, beginner });
    }
    return jobs;
  }
  // Half of the rounds for how it is played, the other half for who and what is better in a duel
  const some = only ? 0 : 1, share = some * Math.ceil((duels ? rounds * 0.6 : rounds) / (people.length * grades.length));
  for (const p of people) for (const g of grades) add(share, { people: p, grades: [g], sets: null });
  if (!duels) return jobs;
  for (const pair of [['easy', 'middle'], ['middle', 'hard']] as Grade[][]) add(some * Math.ceil(rounds * 0.05), { people: 2, grades: pair, sets: null });
  const pairs = SET_NAMES.flatMap((a, i) => SET_NAMES.slice(i + 1).map((b): [SetName, SetName] => [a, b]));
  for (const sets of pairs) add(Math.ceil((rounds * (only ? 1 : 0.3)) / pairs.length), { people: 2, grades: ['hard'], sets });
  return jobs;
}

const add = (count: Count, what: string, much = 1): void => { count[what] = (count[what] ?? 0) + much; };

export function playJob(job: Job | FeelJob): Result | FeelResult {
  if ('scene' in job) return playFeel(job);
  const { id, people, grades, sets } = job, result: Result = {
    id, people, name: grades.join(' : '), seconds: [], waits: [], lives: [], arena: job.arenas[0]!, nobody: 0, kills: {}, events: {}, picked: {}, held: {}, victims: {}, heldWon: {}, expected: {}, won: {}, played: {}, sets, turtle: !!job.turtle,
  };
  for (let i = job.from; i < job.from + job.count; i++) playRound(job, i, result);
  return result;
}

function playRound({ people, grades, sets, arenas, seed, beginner, turtle, shape }: Job, i: number, out: Result): void {
  const rng = createRng(seed * 7919 + i * 104729 + people), arena = arenaOf(arenas[i % arenas.length]!, people, shape);
  const world = createWorld({ arena, people: Array.from({ length: people }, (_, k) => `${k}`), seed: rng.state }), turn = i % 2;
  const gradeOf = (k: number): Grade => grades[(k + turn) % grades.length]!, setOf = (k: number): SetName => sets![(k + turn) % 2]!;
  const brains = world.fighters.map((f): Brain => createBrain(gradeOf(f.id), rng.state + f.id * 31 + 1)), had = world.fighters.map(() => new Set<WeaponKind>());
  const beginning = beginner ? createBeginner(rng.state + 77) : null;
  const hides = turtle ? createTurtle() : null, hidden = turn;
  const stoned = world.fighters.map(() => -Infinity);
  let first = -1, last = -1, closed = false, lived = 0;
  if (sets) equip(world, setOf);
  while (world.phase !== 'over' && world.step < 18000) {
    const were = world.fighters.map(conditionOf), at = world.fighters.map(({ x, y }) => ({ x, y }));
    stepWorld(world, world.fighters.map((f) => (beginning && !f.id ? beginnerInput(world, 0, beginning) : hides && f.id === hidden ? turtleInput(world, f.id, hides) : botInput(world, f.id, brains[f.id]!))));
    for (const f of world.fighters) if (stoned[f.id] === world.step - 1 && SUFFERS.includes(f.state)) stoned[f.id] = world.step;
    for (const f of world.fighters) if (Math.abs(f.x - at[f.id]!.x) > arena.width / 2 || Math.abs(f.y - at[f.id]!.y) > arena.height / 2) add(out.events, 'somebody goes through an edge');
    if (world.edge && !closed) { closed = true; add(out.events, 'the edge closes'); }
    for (const e of world.events) {
      if (e.type === 'hit' && e.kind === 'stone' && world.fighters[e.by]?.state === 'dead') { stoned[e.who] = world.step; add(out.events, 'stones from the stands that hit'); }
      if (e.type !== 'death') continue;
      if (e.by >= 0) { add(out.victims, were[e.who]!); if (were[e.who] === 'on the ground') add(out.events, `killed on the ground ${were[e.by] === 'sitting on somebody' ? 'by whoever sits on them' : 'by a strike'}`); }
      if (first < 0) first = world.step;
      last = e.who;
      if (beginner && !e.who) lived = world.step;
    }
    if (sets && world.phase === 'fight') { world.boxes = []; world.nextBox = Infinity; }
    count(world, had, out);
  }
  const { winner } = world;
  if (beginner && winner === 0) add(out.events, 'beginner wins');
  if (beginner && closed) add(out.events, 'closes');
  if (beginner) out.lives.push((lived || world.step) / 60 - 2.5);
  out.seconds.push((world.step * 1) / 60 - 2.5);
  out.waits.push((world.step - first) / 60);
  if (last >= 0 && world.step - stoned[last]! < DECIDES * 60) add(out.events, 'last kill after a stone from the stands');
  if (winner < 0) out.nobody++;
  for (const f of world.fighters) {
    for (const kind of had[f.id]!) { add(out.held, kind); add(out.expected, kind, 1 / people); if (f.id === winner) add(out.heldWon, kind); }
    const name = turtle !== undefined ? (f.id === hidden ? 'mine' : 'other') : sets ? setOf(f.id) : gradeOf(f.id);
    add(out.played, name);
    if (f.id === winner) add(out.won, name);
  }
}
/** What somebody was doing, for those who are killed in the next step */
function conditionOf(f: Fighter): string {
  if (['down', 'missed', 'getup', 'pinned'].includes(f.state)) return 'on the ground';
  if (f.state === 'stagger') return 'staggering';
  if (f.state === 'pin') return 'sitting on somebody';
  if (f.phase === 'recover') return 'after an own strike or throw';
  if (f.phase) return 'in an own strike or throw';
  const armed = f.holds.some((k) => k && k !== 'stone' && !WEAPONS[k].shield);
  if (f.state === 'raise') return 'while blocking';
  return armed ? 'ready, with a blade' : f.holds.some(Boolean) ? 'ready, without a blade' : 'ready, with empty hands';
}
function equip(world: World, setOf: (k: number) => SetName): void {
  for (const f of world.fighters) {
    const [first, second] = SETS[setOf(f.id)] as readonly WeaponKind[];
    f.holds = WEAPONS[first!].hands === 2 ? [first!, first!] : [second ?? null, first!];
  }
}
function count(world: World, had: Set<WeaponKind>[], out: Result): void {
  for (const e of world.events) switch (e.type) {
    case 'pickup': add(out.picked, e.kind); had[e.who]!.add(e.kind); break;
    case 'hit':
      add(out.events, `${e.thrown ? 'thrown' : 'struck'} ${e.kills ? 'kills' : 'hits'}`);
      if (e.kills) add(out.kills, `${e.by < 0 ? 'stands ' : e.thrown ? 'thrown ' : ''}${e.kind}`);
      if (e.kills && e.by === e.who) add(out.events, 'by their own weapon');
      break;
    case 'punch': if (!e.left) add(out.kills, 'pinned'); break;
    case 'block': add(out.events, e.perfect ? 'perfect blocks' : e.broken ? 'broken blocks' : 'blocks'); break;
    case 'clash': add(out.events, 'clashes'); break;
    case 'deflect': add(out.events, 'knocked away'); break;
    case 'catch': add(out.events, 'catches'); break;
    case 'throw': add(out.events, 'throws'); break;
    case 'roll': add(out.events, 'rolls'); break;
    case 'jump': add(out.events, 'jumps'); break;
    case 'lands': if (e.on >= 0) add(out.events, 'jumps that meet somebody'); break;
    case 'down': add(out.events, 'knocked down'); break;
    case 'stoneThrown': if (e.from >= 0) add(out.events, 'stones from the stands'); break;
    case 'edge': add(out.events, 'edges'); break;
    default: break;
  }
}

const merge = (list: Count[]): Count => { const all: Count = {}; for (const c of list) for (const [k, v] of Object.entries(c)) add(all, k, v); return all; };
const sum = (count: Count): number => Object.values(count).reduce((a, b) => a + b, 0);
const percent = (share: number): string => `${(share * 100).toFixed(0)} %`;

function table(head: string[], rows: string[][]): string {
  const wide = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: string[]): string => `| ${cells.map((c, i) => (i ? c.padStart(wide[i]!) : c.padEnd(wide[i]!))).join(' | ')} |`;
  return [line(head), `|${wide.map((w) => '-'.repeat(w + 2)).join('|')}|`, ...rows.map(line)].join('\n');
}

/** Three bots of a grade, or as many as --people says, and somebody on their first evening */
function evening({ grades, arenas }: Options, results: Result[]): string {
  const rows = grades.flatMap((g) => [...arenas, 'all'].map((a) => {
    const these = results.filter((r) => r.name === g && (a === 'all' || r.arena === a)), s = these.flatMap((r) => r.seconds).sort((x, y) => x - y), lives = these.flatMap((r) => r.lives).sort((x, y) => x - y);
    const middle = (list: number[]): string => list[Math.floor(list.length / 2)]!.toFixed(0);
    return [g, a, `${s.length}`, percent((merge(these.map((r) => r.events))['beginner wins'] ?? 0) / s.length), middle(s), s[Math.floor(s.length * 0.9)]!.toFixed(0), middle(lives), percent((merge(these.map((r) => r.events))['closes'] ?? 0) / s.length)];
  }));
  return `Somebody on their first evening against ${results[0]!.people - 1} bots\n\n${table(['bots', 'arena', 'rounds', 'they win', 'median s', '90 %', 'they live s', 'edge closes'], rows)}`;
}

export function report(options: Options, all: (Result | FeelResult)[]): string {
  if (options.feel) { const { head, rows } = feelRows(all as FeelResult[]); return table(head, rows); }
  const results = all as Result[];
  const { people, grades, only, beginner } = options;
  if (options.turtle) return hiding(results);
  if (beginner) return evening(options, results);
  if (only) return duels(results);
  const free = results.filter((r) => !r.sets && !r.name.includes(':')), out: string[] = [];
  const at = (list: number[], share: number): string => list[Math.floor(share * (list.length - 1))]!.toFixed(0);
  out.push('Seconds of a round', table(['people, grade', 'rounds', '10 %', 'median', '90 %', 'longest', 'nobody won', 'first out waits', '95 %'], people.flatMap((p) => grades.map((g) => {
    const these = free.filter((r) => r.people === p && r.name === g), w = these.flatMap((r) => r.waits).sort((a, b) => a - b), s = these.flatMap((r) => r.seconds).sort((a, b) => a - b);
    return [`${p}, ${g}`, `${s.length}`, at(s, 0.1), at(s, 0.5), at(s, 0.9), at(s, 1), `${these.reduce((n, r) => n + r.nobody, 0)}`, at(w, 0.5), at(w, 0.95)];
  }))));
  const groups = people.map((p) => free.filter((r) => r.people === p)), killed = groups.map((g) => merge(g.map((r) => r.kills))), names = Object.entries(merge(killed)).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  out.push('What kills, share', table(['', ...people.map((p) => `${p} people`)], names.map((n) => [n, ...killed.map((k) => percent((k[n] ?? 0) / sum(k)))])));
  const victims = groups.map((g) => merge(g.map((r) => r.victims)));
  out.push('Who is killed, share', table(['', ...people.map((p) => `${p} people`)], Object.keys(merge(victims)).sort().map((n) => [n, ...victims.map((v) => percent((v[n] ?? 0) / sum(v)))])));
  const rounds = groups.map((g) => g.reduce((n, r) => n + r.seconds.length, 0)), happened = groups.map((g) => merge(g.map((r) => r.events)));
  out.push('How often in a round', table(['', ...people.map((p) => `${p} people`)], Object.keys(merge(happened)).sort().map((n) => [n, ...happened.map((h, i) => ((h[n] ?? 0) / rounds[i]!).toFixed(2))])));
  const kills = merge(killed), picked = merge(free.map((r) => r.picked)), won = merge(free.map((r) => r.heldWon)), expected = merge(free.map((r) => r.expected)), every = sum(kills);
  out.push('Weapons. Wins: how much more often than by chance whoever has held it wins', table(['', 'struck kills', 'thrown kills', 'picked up', 'wins'], WEAPON_KINDS.map((k) =>
    [k, percent((kills[k] ?? 0) / every), percent((kills[`thrown ${k}`] ?? 0) / every), `${picked[k] ?? 0}`, expected[k] ? ((won[k] ?? 0) / expected[k]!).toFixed(2) : '-'])));
  const pairs = results.filter((r) => r.name.includes(':')), sets = results.filter((r) => r.sets);
  if (pairs.length) out.push('Duels between grades', table(['', 'won by the better'], [...new Set(pairs.map((r) => r.name))].map((n) => {
    const w = merge(pairs.filter((r) => r.name === n).map((r) => r.won)), better = n.split(' : ')[1]!;
    return [n, percent((w[better] ?? 0) / sum(w))];
  })));
  if (sets.length) out.push('Duels with these weapons from the beginning, hard against hard', duels(sets));
  return out.join('\n\n');
}
/** Whoever only blocks and strikes back against a hard bot, next to a hard bot in their place */
function hiding(results: Result[]): string {
  const share = (mine: SetName, other: SetName | null, turtle: boolean): string => { const won = merge(results.filter((r) => r.sets![0] === mine && (!other || r.sets![1] === other) && r.turtle === turtle).map((r) => r.won)); return percent((won.mine ?? 0) / Math.max(1, sum(won))); };
  return HIDES.map((mine) => table([`${mine}, against a hard bot with`, 'only blocks and strikes back wins', 'a hard bot wins'], [...SET_NAMES, null].map((o) => [o ?? 'all', share(mine, o, true), share(mine, o, false)]))).join('\n\n');
}
function duels(results: Result[]): string {
  const won = merge(results.map((r) => r.won)), played = merge(results.map((r) => r.played)), share = (n: SetName): number => (won[n] ?? 0) / (played[n] ?? 1);
  const against = (a: SetName, b: SetName): string => {
    const these = results.filter((r) => r.sets!.includes(a) && r.sets!.includes(b));
    return a === b ? '' : percent(sum(merge(these.map((r) => ({ [a]: r.won[a] ?? 0 })))) / sum(merge(these.map((r) => r.won))));
  };
  return table(['won', 'all', ...SET_NAMES], SET_NAMES.map((n) => [n, percent(share(n)), ...SET_NAMES.map((m) => against(n, m))]));
}
