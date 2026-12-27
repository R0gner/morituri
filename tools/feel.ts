/**
 * Whether it is fun to fight against bots, as numbers (#51): do they come, do they hit, can one get at them, does a round end.
 * `npm run balance -- --feel`. The same seeds give the same rounds, so before and after a change can be compared.
 */
import { ARENAS, arenaOf, botInput, createBrain, createRng, createWorld, emptyInput, numbers, stepWorld, strikeOf, turnTo, wrapDelta, type Fighter, type Grade, type Input, type World } from '../src/sim';
import { firstOnTheWay } from '../src/sim/paths';
import { beginnerInput, createBeginner } from './beginner';

/** bots: four of them. walker: a duel with somebody who walks straight at them, both with a sword. bare: the bot has to find something first. evening: three of them and a beginner */
export type Scene = 'bots' | 'walker' | 'bare' | 'evening';
export const SCENES: readonly Scene[] = ['bots', 'walker', 'bare', 'evening'];
export interface FeelJob { scene: Scene; id: number; from: number; count: number; seed: number; grade: Grade }
type Tally = Record<string, number>;
export interface FeelResult { id: number; scene: Scene; grade: Grade; n: Tally; reach: number[]; hit: number[]; first: number[]; tail: number[]; rounds: number[] }

const PER_SECOND = numbers.STEPS_PER_SECOND;
/** m/s away from the closest one, from which on it counts as backing off */
const BACKS = 0.5;
/** Metres within which it is a fight */
const CLOSE = 4;
/** Two rolls within so many seconds are "several in a row" */
const ROW = 2;
/** The walker gives up after so many seconds */
const LONGEST = 60;
const SPEED_STILL = 0.4;

const distance = (world: World, a: Fighter, b: Fighter): number => Math.hypot(...wrapDelta(world, b.x - a.x, b.y - a.y));
const closest = (world: World, f: Fighter): Fighter | null => world.fighters.reduce<Fighter | null>((best, o) => (o === f || o.state === 'dead' || (best && distance(world, f, best) <= distance(world, f, o)) ? best : o), null);
const reachOf = (f: Fighter): number => Math.max(...f.holds.map((k) => strikeOf(k).reach)) + numbers.RADIUS;
/** Whether they stand in front of this strike, with so many metres to spare */
function inFront(world: World, a: Fighter, b: Fighter, spare: number): boolean {
  const { reach, arc } = strikeOf(a.holds[a.hand]), [dx, dy] = wrapDelta(world, b.x - a.x, b.y - a.y);
  return Math.hypot(dx, dy) < reach + numbers.RADIUS + spare && Math.abs(turnTo(a.angle, Math.atan2(dy, dx))) < arc / 2 + 0.5;
}

/** Straight at the closest one, and a strike as soon as they are in reach. Nothing hits this one: only the way there is measured. */
function walks(world: World, f: Fighter): Input {
  const input = emptyInput(), foe = closest(world, f);
  if (!foe || world.phase !== 'fight') return input;
  const via = firstOnTheWay(world.arena, f, foe), [x, y] = wrapDelta(world, via.x - f.x, via.y - f.y), far = Math.hypot(x, y) || 1;
  [input.moveX, input.moveY] = [x / far, y / far];
  [input.lookX, input.lookY] = wrapDelta(world, foe.x - f.x, foe.y - f.y);
  input.hand[1] = distance(world, f, foe) < reachOf(f) - 0.1 && !f.before.hand[1];
  return input;
}

export function playFeel({ scene, id, from, count, seed, grade }: FeelJob): FeelResult {
  const out: FeelResult = { id, scene, grade, n: {}, reach: [], hit: [], first: [], tail: [], rounds: [] };
  for (let i = from; i < from + count; i++) round(scene, grade, seed, i, out);
  return out;
}

function round(scene: Scene, grade: Grade, seed: number, i: number, out: FeelResult): void {
  const alone = scene === 'walker' || scene === 'bare', people = alone ? 2 : 4, rng = createRng(seed * 7919 + i * 104729 + people), arena = arenaOf(ARENAS[i % ARENAS.length]!.id, people);
  const world = createWorld({ arena, people: Array.from({ length: people }, (_, k) => `${k}`), seed: rng.state });
  const brains = world.fighters.map((f) => createBrain(grade, rng.state + f.id * 31 + 1)), beginner = createBeginner(rng.state + 77);
  const isBot = (f: Fighter): boolean => scene === 'bots' || f.id > 0;
  const add = (what: string, much = 1): void => { out.n[what] = (out.n[what] ?? 0) + much; };
  /** Strikes that have begun with somebody in front, until they are over */
  const open = new Map<number, { on: number[]; met: boolean }>(), rolled = world.fighters.map(() => -Infinity);
  if (alone) for (const f of world.fighters) if (!f.id || scene === 'walker') f.holds = [null, 'sword'];
  let died = 0, reached = 0, hitYet = false, struck = false;
  const person = (f: Fighter): Input => (alone ? walks(world, f) : beginnerInput(world, 0, beginner));
  while (world.phase !== 'over' && world.step < 18000) {
    const was = world.fighters.map((f) => f.state);
    if (alone) world.fighters[0]!.safe = numbers.SAFE;
    stepWorld(world, world.fighters.map((f) => (isBot(f) ? botInput(world, f.id, brains[f.id]!, died > 0) : person(f))));
    const since = world.step / PER_SECOND - numbers.RISE;
    if (alone) {
      if (scene === 'walker') { world.boxes = []; world.nextBox = Infinity; }
      const [a, b] = world.fighters as [Fighter, Fighter];
      if (since > 0 && !reached && distance(world, a, b) < reachOf(a) - 0.1) out.reach.push(reached = since);
      // Nothing hits the walker, but it would have
      if (!struck && b.state === 'strike' && b.phase === 'active' && inFront(world, b, a, 0)) { struck = true; out.first.push(since); }
      if (since > LONGEST) break;
    }
    for (const f of world.fighters) {
      if (f.state === 'strike' && (was[f.id] !== 'strike' || f.time < 0.001)) {
        settle(f.id);
        const on = world.fighters.filter((o) => o !== f && o.state !== 'dead' && inFront(world, f, o, 0.3)).map((o) => o.id);
        if (isBot(f)) {
          add('strikes');
          if (f.holds[f.hand]) add('armed strikes');
          if (!world.fighters.some((o) => o !== f && o.state !== 'dead' && inFront(world, f, o, 1.2))) add('at nobody');
        }
        if (on.length) open.set(f.id, { on, met: false });
      }
      if (f.state !== 'strike') settle(f.id);
      if (!isBot(f) || f.state === 'dead' || world.phase !== 'fight') continue;
      add('time');
      if (f.state === 'roll') add('rolling');
      if (!['free', 'raise', 'roll'].includes(f.state)) continue;
      const near = closest(world, f);
      if (!near) continue;
      const [dx, dy] = wrapDelta(world, near.x - f.x, near.y - f.y), far = Math.hypot(dx, dy) || 1, toward = (f.vx * dx + f.vy * dy) / far;
      add('own feet');
      if (toward < -BACKS) add('backs');
      if (far < CLOSE && f.holds.some((k) => k && strikeOf(k).effect === 'kill')) { add('close'); if (toward < -BACKS) add('backs close'); }
      if (f.state === 'free' && Math.hypot(f.vx, f.vy) < SPEED_STILL) add('still');
    }
    for (const e of world.events) switch (e.type) {
      case 'roll':
        if (!isBot(world.fighters[e.who]!)) break;
        if (was[e.who] === 'down') { add('rolls up'); break; }
        add('rolls');
        if (world.step - rolled[e.who]! < ROW * PER_SECOND) add('rolls in a row');
        rolled[e.who] = world.step;
        break;
      case 'throw': if (isBot(world.fighters[e.who]!)) add('throws'); break;
      case 'hit':
        if (e.by < 0 || e.by === e.who) break;
        if (!e.thrown) meets(e.by);
        if (isBot(world.fighters[e.by]!) && (!e.thrown || world.fighters[e.by]!.state !== 'dead' || e.kind !== 'stone')) add(e.thrown ? 'throws that hit' : e.kind === 'fist' ? 'fists that hit' : 'armed that hit');
        if (alone && e.by === 0 && !hitYet) { hitYet = true; out.hit.push(since); if (!struck) { struck = true; out.first.push(since); add('walker first'); } }
        break;
      case 'block': if (e.by >= 0) meets(e.by); break;
      case 'clash': meets(e.a); meets(e.b); break;
      case 'death': if (scene === 'evening' && !e.who) died = world.step; break;
      default: break;
    }
  }
  out.rounds.push(world.step / PER_SECOND - numbers.RISE);
  // Only rounds that went on without the person: at least two bots were left
  if (died && died < world.step) out.tail.push((world.step - died) / PER_SECOND);

  function meets(who: number): void { const o = open.get(who); if (o) o.met = true; }
  function settle(who: number): void {
    const o = open.get(who);
    if (!o) return;
    open.delete(who);
    const botsMeant = o.on.some((k) => isBot(world.fighters[k]!));
    if (!botsMeant) return;
    add('attacks on bots');
    if (!o.met) add('evaded by bots');
  }
}

const GRADES: readonly Grade[] = ['easy', 'middle', 'hard'];
const PIECE = 10;
export function feelJobs(rounds: number, grades: readonly Grade[], seed: number): FeelJob[] {
  const jobs: FeelJob[] = [], each = Math.ceil(rounds / grades.length / SCENES.length);
  for (const scene of SCENES) for (const grade of grades) for (let from = 0; from < each; from += PIECE) jobs.push({ scene, id: jobs.length, from, count: Math.min(PIECE, each - from), seed, grade });
  return jobs;
}

/** One row for each number, one column for each grade */
export function feelRows(results: readonly FeelResult[]): { head: string[]; rows: string[][] } {
  const grades = GRADES.filter((g) => results.some((r) => r.grade === g));
  const of = (scene: Scene, grade: Grade): FeelResult[] => results.filter((r) => r.scene === scene && r.grade === grade);
  const total = (scene: Scene, grade: Grade, what: string): number => of(scene, grade).reduce((sum, r) => sum + (r.n[what] ?? 0), 0);
  const at = (list: number[], share: number, count = list.length): string => { const s = list.slice().sort((a, b) => a - b), i = Math.floor(count * share); return i < s.length ? s[i]!.toFixed(1) : 'never'; };
  const rows: string[][] = [], row = (name: string, tell: (grade: Grade) => string): void => { rows.push([name, ...grades.map(tell)]); };
  const share = (part: number, all: number): string => (all ? `${((part / all) * 100).toFixed(0)} %` : '-');
  for (const [scene, name] of [['bots', 'bots alone'], ['evening', 'with a beginner']] as const) {
    const n = (g: Grade, what: string): number => total(scene, g, what), perMinute = (what: string) => (g: Grade): string => ((n(g, what) / n(g, 'time')) * PER_SECOND * 60).toFixed(1);
    row(`${name}: moves away from the closest one`, (g) => share(n(g, 'backs'), n(g, 'own feet')));
    row(`${name}: the same with a blade, within ${CLOSE} m`, (g) => share(n(g, 'backs close'), n(g, 'close')));
    row(`${name}: stands still`, (g) => share(n(g, 'still'), n(g, 'own feet')));
    row(`${name}: rolls per minute`, perMinute('rolls'));
    row(`${name}: rolls up from the ground per minute`, perMinute('rolls up'));
    row(`${name}: rolls less than ${ROW} s after the last one`, (g) => share(n(g, 'rolls in a row'), n(g, 'rolls')));
    row(`${name}: armed strikes per minute`, perMinute('armed strikes'));
    row(`${name}: of them hit`, (g) => share(n(g, 'armed that hit'), n(g, 'armed strikes')));
    row(`${name}: strikes with nobody near`, (g) => share(n(g, 'at nobody'), n(g, 'strikes')));
    row(`${name}: throws per minute`, perMinute('throws'));
    row(`${name}: of them hit`, (g) => share(n(g, 'throws that hit'), n(g, 'throws')));
    row(`${name}: attacks on them that they evade`, (g) => share(n(g, 'evaded by bots'), n(g, 'attacks on bots')));
    row(`${name}: a round, median s`, (g) => at(of(scene, g).flatMap((r) => r.rounds), 0.5));
    row(`${name}: a round, 90 % s`, (g) => at(of(scene, g).flatMap((r) => r.rounds), 0.9));
  }
  for (const [scene, name] of [['walker', 'walks at one with a sword'], ['bare', 'walks at one with bare hands']] as const) {
    const duel = (which: 'reach' | 'hit' | 'first', part: number) => (g: Grade): string => { const r = of(scene, g); return at(r.flatMap((o) => o[which]), part, r.flatMap((o) => o.rounds).length); };
    row(`${name}: in reach, median s`, duel('reach', 0.5));
    row(`${name}: in reach, 90 % s`, duel('reach', 0.9));
    row(`${name}: hits, median s`, duel('hit', 0.5));
    row(`${name}: hits, 90 % s`, duel('hit', 0.9));
    row(`${name}: the bot would have hit first`, (g) => { const all = of(scene, g).flatMap((r) => r.first).length; return share(all - total(scene, g, 'walker first'), all); });
  }
  row('seconds of the rules after the person has died, median', (g) => at(of('evening', g).flatMap((r) => r.tail), 0.5));
  row('seconds of the rules after the person has died, 90 %', (g) => at(of('evening', g).flatMap((r) => r.tail), 0.9));
  return { head: ['', ...grades], rows };
}
