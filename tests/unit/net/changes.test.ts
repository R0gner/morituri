/** Somebody else puts the inputs in order from one moment to the next, in the middle of a fight: who plays must not notice it. */
import { expect, test } from 'vitest';
import { sumOf } from '../../../src/net/copy';
import type { World } from '../../../src/sim';
import { evening, NEAR, type Player } from './evening';
import { LINES } from './lag';

const FAR = 3;
type Evening = ReturnType<typeof evening>;
const hostOf = (e: Evening): Player | undefined => e.players.find((p) => p.session?.computes === 'me');
/** What happens in the middle of a fight, who computes afterwards, for how many seconds the picture may wait, and whether the page that computed is gone */
const CASES: Record<string, { does(e: Evening): void; then: 'server' | 'page'; waits: number; without?: true }> = {
  'nothing happens': { does: () => undefined, then: 'page', waits: 0.05 },
  'the page that computes is closed': { does: (e) => hostOf(e)!.bye(), then: 'server', waits: 0.15, without: true },
  'its window is hidden': { does: (e) => hostOf(e)!.session!.setHidden(true), then: 'server', waits: 0.1 },
  'somebody from outside comes in': { does: (e) => e.players[FAR]!.join(), then: 'server', waits: 0.2 },
  'it is gone without a word': { does: (e) => hostOf(e)!.cut(), then: 'server', waits: 2, without: true },
};

/** Everything that is sure on a device, tick by tick, and the blows of the person there: those that were shown, and those that have happened */
function watch(p: Player) {
  const ticks: [number, number][] = [], shown = new Set<string>(), happened = new Set<string>();
  const note = (into: Set<string>, world: World | null | undefined, round: number): void => { const f = world?.fighters.find((o) => o.person === p.people[0]); if (f?.state === 'strike') into.add(`${round} ${world!.step - Math.round(f.time * 60)}`); };
  p.client.turned = () => { const { sure } = p.client; ticks.push([sure.tick, sure.tick % 6 ? 0 : sumOf(sure)]); note(happened, sure.world, sure.round); };
  /** Blows that were seen here and never happened. They may have begun a moment earlier or later. */
  const lost = (): number => Array.from(shown).filter((one) => { const [round, step] = one.split(' ').map(Number) as [number, number]; return !Array.from({ length: 13 }, (_, i) => `${round} ${step + i - 6}`).some((o) => happened.has(o)); }).length;
  return { p, ticks, look: () => { const s = p.client.shown(); note(shown, s?.world, s?.stage.round ?? 0); }, lost, blows: () => shown.size };
}
type Watched = ReturnType<typeof watch>;
/** One tick after the other on every device, and on all of them the same: nothing was taken back, and nothing never told */
function same(all: readonly Watched[], what: string): void {
  const sums = new Map<number, number>();
  for (const { p, ticks } of all) {
    expect(ticks.length, what).toBeGreaterThan(200);
    ticks.forEach(([tick, sum], i) => {
      if (i) expect(tick, what).toBe(ticks[i - 1]![0] + 1);
      expect(sums.get(tick) ?? sum, what).toBe(sum);
      sums.set(tick, sum);
    });
    expect([p.client.counts.differed, p.revived], what).toEqual([0, 0]);
  }
}
const farthest = (players: readonly Player[]): number => Math.max(...players.flatMap((p) => p.client.counts.far.splice(0)));

test.each(Object.entries(CASES))('%s: the same fight goes on, nothing is taken back and nothing is lost', (name, { does, then, waits, without }) => {
  const told = { waited: 0, before: 0, during: 0, after: 0, blows: 0, lost: 0 };
  for (let seed = 1; seed <= 8; seed++) {
    const e = evening([LINES.usual, LINES.steady, LINES.usual, LINES.usual], { seed, near: NEAR, far: [FAR], absent: [FAR], sum: false });
    e.pass(6);
    e.go();
    e.pass(4 + seed * 0.37);
    expect(e.stage.world!.phase).toBe('fight');
    const host = hostOf(e)!, stay = e.players.filter((p) => p.session && !(without && p === host)), all = stay.map(watch), look = (): void => { for (const w of all) w.look(); };
    farthest(stay);
    e.pass(1, look);
    told.before = Math.max(told.before, farthest(stay));
    for (const { client: { counts } } of stay) counts.waited = 0;
    does(e);
    e.pass(1.5, look);
    told.during = Math.max(told.during, farthest(stay));
    e.pass(3.5, look);
    for (const p of stay) expect(p.session!.computes === 'server', name).toBe(then === 'server');
    told.after = Math.max(told.after, farthest(stay));
    told.waited = Math.max(told.waited, ...stay.map((p) => p.client.counts.waited));
    e.pass(0.5);
    same(all, `${name} ${seed}`);
    for (const w of all) { told.blows += w.blows(); told.lost += w.lost(); }
  }
  if (process.env['MEASURE']) console.log(name, JSON.stringify(told));
  expect(told.waited).toBeLessThan(waits);
  expect(told.lost / told.blows).toBeLessThan(0.1);
}, 60_000);

test('one of them takes over between two rounds, and everybody has seen every tick', () => {
  for (let seed = 1; seed <= 4; seed++) {
    const e = evening([LINES.usual, LINES.usual, LINES.bad], { seed, near: NEAR, sum: false }), all = e.players.map(watch);
    e.pass(1);
    e.go();
    for (let i = 0; i < 90 && !hostOf(e); i++) e.pass(1);
    expect([e.stage.round > 0, e.stage.world!.phase, !!hostOf(e)], `seed ${seed}`).toEqual([true, 'over', true]);
    for (const { client: { counts } } of e.players) counts.waited = 0;
    e.pass(8);
    for (const p of e.players) expect(p.client.counts.waited, `seed ${seed}`).toBeLessThan(0.2);
    // The first thing that is sure is the whole stage, and that is not a tick of its own
    for (const w of all) w.ticks.shift();
    same(all, `seed ${seed}`);
  }
}, 60_000);
