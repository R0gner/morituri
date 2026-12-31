/** Once every person of a round is dead nobody waits for the bots: two steps in a tick, the same on every device. */
import { expect, test } from 'vitest';
import { leave, type Person } from '../../../src/sim';
import { sumOf } from '../../../src/net/copy';
import { Local } from '../../../src/net/local';
import { createStage, HURRY, onlyBots, slowOf, tick, type Act } from '../../../src/net/stage';
import { evening } from './evening';

const who = (id: string, bot: boolean): Person => ({ id, name: id, color: '#000000', bot });
const start = (people: Person[]): Act => ({ t: 'start', match: { goal: { kind: 'first', rounds: 5 }, arenas: ['sands'], seed: 4 }, people, grade: 'middle' });
const BOTS = [who('bot-1', true), who('bot-2', true), who('bot-3', true)];

test('time runs faster from when the last person is dead until the round is over, not before and not after', () => {
  const stage = createStage();
  tick(stage, { acts: [start([who('a', false), who('b', false), ...BOTS])] });
  for (let i = 0; i < 160; i++) tick(stage, {});
  const world = stage.world!, stepsIn = (ticks: number): number => { const from = world.step; for (let i = 0; i < ticks; i++) tick(stage, {}); return world.step - from; };
  expect(world.phase).toBe('fight');
  leave(world, 'a');
  expect(stepsIn(5)).toBe(5);
  leave(world, 'b');
  expect(stepsIn(1)).toBe(1);
  expect(onlyBots(stage)).toBe(true);
  expect(stepsIn(5)).toBe(5 * HURRY);
  let at = 0;
  while (stage.world!.phase === 'fight') { at = world.step; tick(stage, {}); }
  expect(world.step - at).toBeLessThanOrEqual(HURRY);
  expect(slowOf(stage)).toBeLessThan(1);
  expect(stage.rest).toBeLessThan(1);
});

test('a round of bots alone is there to be watched', () => {
  const stage = createStage();
  tick(stage, { acts: [start(BOTS)] });
  while (stage.world!.phase !== 'over') { expect(slowOf(stage)).toBe(1); tick(stage, {}); }
});

test('the picture goes evenly over both steps', () => {
  const local = new Local(), none = (): Record<string, number> => ({});
  local.act(start([who('a', false), ...BOTS]));
  local.pass(160, none);
  leave(local.sure.world!, 'a');
  local.pass(2, none);
  const now = local.sure.world!.step, shown = [0.25, 0.25, 0.25].map(() => { local.pass(0.25, none); return local.shown()!; });
  expect(shown.map((s) => s.blend)).toEqual([0.25, 0.5, 0.75].map((b) => expect.closeTo(b, 5)));
  expect(local.sure.world!.step).toBe(now);
  const was = local.sure.world!.fighters.map((f) => f.x);
  local.pass(0.25, none);
  expect(local.sure.world!.step).toBe(now + HURRY);
  expect(local.shown()!.before.fighters.map((f) => f.x)).toEqual(was);
});

// Seed 1: both of them die early in it
test('online all have the same fight then as well', () => {
  const line = { ping: 80, jitter: 10 }, e = evening([line, line], { seed: 1, fill: 8 });
  let hurried = 0;
  e.pass(1);
  e.go();
  e.pass(35, () => { if (onlyBots(e.stage)) hurried++; });
  expect(hurried).toBeGreaterThan(0);
  for (const { client, revived } of e.players) {
    expect(sumOf(client.sure)).toBe(e.sums.get(client.sure.tick));
    expect([client.counts.differed, revived]).toEqual([0, 0]);
  }
}, 30_000);
