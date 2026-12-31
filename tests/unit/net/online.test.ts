/** Several devices and a server with a bad net between them: all have the same fight, and nobody is told something that is taken back. */
import { expect, test } from 'vitest';
import { arenas, checkStage } from '../../../src/net/check';
import { read, sumOf, write } from '../../../src/net/copy';
import { orderOf, toServer } from '../../../src/net/messages';
import { createStage, isPacked, NOTHING, pack, tick, unpack, type Act } from '../../../src/net/stage';
import { arenaOf } from '../../../src/sim';
import { evening, report } from './evening';

const line = (ping: number, jitter = 5, stall = 0) => ({ ping, jitter, stall, every: 2000 });
const CASES = [
  ['two, 20 ms', [line(20), line(20)]],
  ['two, 60 ms', [line(60), line(60)]],
  ['four, 20 to 120 ms', [line(20), line(60), line(120), line(80)]],
  ['two, 60 ms, 20 ms jitter, 250 ms of nothing every 2 s', [line(60, 20, 250), line(60, 20, 250)]],
] as const;

test.each(CASES)('%s: the same stage everywhere, and nobody comes back to life', (name, lines) => {
  const SECONDS = 40, e = evening(lines, { seed: 5 });
  e.pass(1);
  e.go();
  e.pass(SECONDS);
  expect(e.stage.round).toBeGreaterThan(1);
  for (const p of e.players) {
    const { sure } = p.client, told = report(p, SECONDS);
    if (process.env['MEASURE']) console.log(name, JSON.stringify(told));
    expect(sure.tick).toBeGreaterThan(e.stage.tick - 60);
    expect(sumOf(sure)).toBe(e.sums.get(sure.tick));
    expect([told.differed, told.revived]).toEqual([0, 0]);
    // Every round that is over was told once
    expect(p.events.filter((x) => x.type === 'roundOver').length).toBe(sure.round - (sure.world!.phase === 'over' ? 0 : 1));
  }
}, 30_000);

test('whoever was cut off comes back into the same place, and meanwhile a bot fights for them', () => {
  const e = evening([line(40), line(40)], { seed: 3 }), [, away] = e.players;
  e.pass(1);
  e.go();
  e.pass(3);
  away!.cut();
  e.pass(11);
  expect(e.stage.away).toEqual(['p10']);
  expect(away!.client.waiting).toBe(true);
  away!.join();
  e.pass(2);
  expect(e.stage.away).toEqual([]);
  expect(away!.client.waiting).toBe(false);
  expect(sumOf(away!.client.sure)).toBe(e.sums.get(away!.client.sure.tick));
});

test('whoever has another stage gets the whole one and goes on', () => {
  const e = evening([line(40), line(40)], { seed: 3 }), { client } = e.players[0]!;
  e.pass(1);
  e.go();
  e.pass(4);
  client.sure.world!.fighters[0]!.x += 0.5;
  e.pass(3);
  expect(client.counts.differed).toBeGreaterThan(0);
  expect(sumOf(client.sure)).toBe(e.sums.get(client.sure.tick));
});

test('an input is one number, and never longer than before', () => {
  const input = { moveX: -0.6, moveY: 0.8, lookX: 1, lookY: -1, strike: false, block: false, throw: false, take: false, roll: false, jump: false };
  expect(unpack(pack(input))).toEqual(input);
  // Every button for itself, and all together
  const buttons = ['strike', 'block', 'throw', 'take', 'roll', 'jump'] as const, all = Object.fromEntries(buttons.map((b) => [b, true]));
  for (const more of [...buttons.map((b) => ({ [b]: true })), all]) expect(unpack(pack({ ...input, ...more }))).toEqual({ ...input, ...more });
  expect(isPacked(pack({ ...input, moveX: 1, moveY: 1, lookX: 1, ...all }))).toBe(true);
  expect(pack(unpack(NOTHING))).toBe(NOTHING);
  const { moveX, moveY } = unpack(pack({ ...input, moveX: Math.SQRT1_2, moveY: Math.SQRT1_2 }));
  expect(moveX * moveX + moveY * moveY).toBeLessThanOrEqual(1);
});

test('a stage as a text is the same stage, also in the middle of the last kill', () => {
  const stage = createStage(), people = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, color: '#000000', bot: true }));
  tick(stage, { acts: [{ t: 'start', match: { goal: { kind: 'first', rounds: 9 }, arenas: ['gates', 'sands'], seed: 4 }, people, grade: 'hard' }] });
  for (let i = 0; i < 6000; i++) {
    tick(stage, {});
    if (i % 500) continue;
    const other = read(write(stage));
    for (let k = 0; k < 120; k++) tick(other, {});
    const same = read(write(stage));
    for (let k = 0; k < 120; k++) tick(same, {});
    expect(sumOf(other)).toBe(sumOf(same));
  }
  const back = read(write(stage));
  for (let i = 0; i < 600; i++) { tick(stage, {}); tick(back, {}); }
  expect(sumOf(back)).toBe(sumOf(stage));
});

test('the shape of the arena is part of the stage, within its limits, and online nobody can ask for one', () => {
  const people = ['a', 'b'].map((id) => ({ id, name: id, color: '#000000', bot: true })), start: Act = { t: 'start', match: { goal: { kind: 'first', rounds: 9 }, arenas: ['cross'], seed: 4 }, people, grade: 'hard', shape: 1.5 };
  const stage = createStage();
  tick(stage, { acts: [start] });
  for (let i = 0; i < 300; i++) tick(stage, {});
  const text = write(stage), back = checkStage(read(text));
  expect(back.world!.arena).toBe(arenaOf('cross', 2, 1.5));
  expect(sumOf(back)).toBe(sumOf(stage));
  for (let i = 0; i < 300; i++) { tick(stage, {}); tick(back, {}); }
  expect(sumOf(back)).toBe(sumOf(stage));
  // Of the arena that is there, and of the next one
  expect(text.split('1.5')).toHaveLength(3);
  for (const shape of ['1', '9', '-1.5', '1e99', '"1.5"', '{}', 'true']) for (const what of ['"arena":', '"shape":']) expect(() => checkStage(read(text.replace(`${what}1.5`, `${what}${shape}`))), what + shape).toThrow();
  // At 16:9 nothing of it is in the text, and from the network such an act comes without it
  const usual = createStage(), order = orderOf({ acts: [start] }, arenas)!;
  tick(usual, order);
  expect(usual.world!.arena).toBe(arenaOf('cross', 2));
  expect(write(usual)).not.toContain('shape');
});

test('what makes no sense is not understood', () => {
  for (const text of ['', '{', 'null', '[]', '{"t":"in","at":1,"inputs":[["x"]]}', '{"t":"in","at":-1,"inputs":[]}', '{"t":"hi","version":1,"room":"r","seats":[{"id":"bot-1","key":"k","name":"n","color":"#000000"}]}',
    '{"t":"go","wish":{"goal":{"kind":"first","rounds":1e9},"arenas":["sands"],"fill":0,"grade":"hard"}}', '{"t":"go","wish":{"goal":{"kind":"first","rounds":3},"arenas":["nowhere"],"fill":0,"grade":"hard"}}']) expect(toServer(text, ['sands']), text).toBeNull();
});
