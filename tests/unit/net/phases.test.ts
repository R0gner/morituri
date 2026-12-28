/** Whatever can happen in a match: somebody else can go on with it from there, and it goes on in the same way. */
import { expect, test } from 'vitest';
import { arenas, checkStage } from '../../../src/net/check';
import { read, sumOf, write } from '../../../src/net/copy';
import type { Wish } from '../../../src/net/messages';
import { Room } from '../../../src/net/room';
import type { Person } from '../../../src/sim';

const make = (seed: number): Room => new Room({ send: () => undefined, backlog: () => 0 }, {
  seed: () => seed, color: () => '#123456',
  fill: (people: readonly Person[], count: number) => [...people, ...Array.from({ length: count }, (_, i) => ({ id: `bot-${i}`, name: 'Bot', color: '#000000', bot: true }))],
});

/** Plays one match to its end and a little further. Returns everything it went through, and what could not be loaded. */
function play(kind: Wish['goal']['kind'], people: number, seed: number): { seen: Set<string>; failed: Set<string>; over: boolean } {
  const r = make(seed), seen = new Set<string>(), failed = new Set<string>();
  r.join(1);
  r.here(1);
  const say = (message: object): void => r.message(1, JSON.stringify(message));
  say({ t: 'hi', seats: [{ id: 'a', key: 'k', name: 'Anna', color: '#aa0000' }] });
  say({ t: 'go', wish: { goal: { kind, rounds: 2 }, arenas: [...arenas], fill: people, grade: 'hard' } satisfies Wish });
  /** The one who has gone on from the last state, and until when both are compared */
  let other: Room | null = null, until = 0, before = '', after = 0;
  for (let i = 0; i < 60 * 60 * 15 && after < 120; i++) {
    r.tick();
    const { stage } = r, { match, world, inRound, counted } = stage;
    if (match?.winner) after++;
    if (other) {
      other.tick();
      if (i === until) { if (sumOf(other.stage) !== sumOf(stage)) failed.add(`${before}: goes on in another way`); other = null; }
    }
    const phase = !match || !world ? 'no match' : [world.phase, world.fighters.length < inRound.length ? 'a decider of some' : 'all fight', counted ? 'counted' : '', match.winner ? 'won' : ''].filter(Boolean).join(', ');
    if (phase === before && i % 307) continue;
    before = phase;
    seen.add(phase);
    try {
      const next = make(seed);
      next.load(r.save());
      // It asks what the devices have seen: the same
      next.here(1); next.message(1, JSON.stringify({ t: 'have', tick: stage.tick, orders: [], at: 0, inputs: [] }));
      if (!other) { other = next; until = i + 20; }
    } catch (e) { failed.add(`${phase}: ${String(e)}`); }
  }
  return { seen, failed, over: after === 120 };
}

test.each([2, 3, 4, 5, 6, 7, 8])('%i people: every phase of whole matches can be saved and loaded, however they are won', (people) => {
  const seen = new Set<string>(), failed = new Set<string>();
  // A decider does not come in every match
  for (let seed = 1; seed <= 12 && (seed <= 2 || (people > 2 && !Array.from(seen).some((s) => s.includes('decider')))); seed++) for (const kind of ['fixed', 'first'] as const) {
    const told = play(kind, people, seed);
    expect([kind, seed, told.over]).toEqual([kind, seed, true]);
    told.seen.forEach((s) => seen.add(s));
    told.failed.forEach((s) => failed.add(s));
  }
  expect(Array.from(failed)).toEqual([]);
  for (const phase of ['rise', 'fight', 'over']) {
    expect(Array.from(seen)).toContain(`${phase}, all fight`);
    if (people > 2) expect(Array.from(seen)).toContain(`${phase}, a decider of some`);
  }
  expect(Array.from(seen)).toEqual(expect.arrayContaining(['over, all fight, counted']));
}, 60_000);

test('only those who are in the round fight in it, each once and in their order', () => {
  const r = make(1);
  r.join(1);
  r.message(1, JSON.stringify({ t: 'hi', seats: [{ id: 'a', key: 'k', name: 'Anna', color: '#aa0000' }] }));
  r.message(1, JSON.stringify({ t: 'go', wish: { goal: { kind: 'fixed', rounds: 2 }, arenas: ['sands'], fill: 4, grade: 'hard' } }));
  for (let i = 0; i < 10; i++) r.tick();
  const but = (change: (names: string[]) => string[], round = 2) => () => {
    const stage = read(write(r.stage)), { fighters } = stage.world!, names = change(fighters.map((f) => f.person));
    stage.match!.round = round;
    stage.world!.fighters = names.map((person, id) => ({ ...fighters[Math.min(id, fighters.length - 1)]!, id, person }));
    return checkStage(stage);
  };
  expect(but((n) => n)).not.toThrow();
  expect(but((n) => [n[0]!, n[2]!])).not.toThrow();
  // Before the decider everybody does
  expect(but((n) => [n[0]!, n[2]!], 1)).toThrow('the fighters');
  for (const wrong of [() => [], (n: string[]) => [n[1]!, n[0]!], (n: string[]) => [n[0]!, n[0]!], (n: string[]) => [n[0]!, 'somebody'], (n: string[]) => [...n, n[3]!]]) expect(but(wrong)).toThrow('the fighters');
});
