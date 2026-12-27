/** The loop: steps, pictures, events and rounds belong together. */
import { expect, test } from 'vitest';
import { Game, SCORE_TIME } from '../../src/game';
import { emptyInput, numbers, type Frame, type Person } from '../../src/sim';

const people: Person[] = ['a', 'b'].map((id) => ({ id, name: id, color: '#ffffff', bot: false }));
function begin() {
  const frames: Frame[] = [], begins: string[][] = [], overs: string[] = [];
  const game = new Game({
    parts: [{ begin: (_, who) => { begins.push(who.map((p) => p.id)); }, show: (f) => { frames.push(f); } }],
    read: () => new Map([['a', { ...emptyInput(), moveX: 1 }]]),
    over: (m) => { overs.push(m.winner!); },
  });
  game.start({ goal: { kind: 'first', rounds: 2 }, arenas: ['sands'], seed: 1 }, people);
  return { game, frames, begins, overs };
}

test.each([30, 60, 144])('sixty steps in a second with %i pictures', (rate) => {
  const { game } = begin();
  for (let i = 0; i < rate; i++) game.picture(1 / rate);
  expect(game.world!.step).toBeGreaterThanOrEqual(59);
  expect(game.world!.step).toBeLessThanOrEqual(60);
});

test('no event is lost and none comes twice, however slow the pictures are', () => {
  for (const rate of [13, 144]) {
    const { game, frames } = begin();
    for (let i = 0; i < rate * 3; i++) game.picture(1 / rate);
    expect(frames.flatMap((f) => f.events).filter((e) => e.type === 'roundStart')).toHaveLength(1);
  }
});

test('whoever comes late plays from the next round on', () => {
  const { game, begins } = begin();
  game.change([...people, { id: 'c', name: 'c', color: '#ffffff', bot: false }]);
  expect(game.world!.fighters).toHaveLength(2);
  game.world!.phase = 'over';
  game.step(200);
  expect(begins[1]).toEqual(['a', 'b', 'c']);
  expect(game.world!.fighters).toHaveLength(3);
});

test('whoever leaves dies at once, and nobody has killed them', () => {
  const { game, frames } = begin();
  game.change([people[0]!]);
  game.step();
  expect(frames.flatMap((f) => f.events)).toContainEqual(expect.objectContaining({ type: 'death', who: game.world!.fighters.find((f) => f.person === 'b')!.id, by: -1 }));
});

test('after the last kill time is slow, then comes the next round, and at the end somebody has won', () => {
  const { game, frames, begins, overs } = begin();
  const kill = (): void => { game.world!.phase = 'over'; game.world!.winner = game.world!.fighters.find((f) => f.person === 'b')!.id; };
  kill();
  let seconds = 0;
  while (begins.length < 2 && seconds < 10) { game.picture(1 / 60); seconds += 1 / 60; }
  expect(frames[5]!.slow).toBe(numbers.LAST_KILL.slow);
  expect(seconds).toBeGreaterThan(numbers.LAST_KILL.time + SCORE_TIME - 0.2);
  expect(seconds).toBeLessThan(numbers.LAST_KILL.time + SCORE_TIME + 0.2);
  kill();
  for (let i = 0; i < 400; i++) game.picture(1 / 60);
  expect(overs).toEqual(['b']);
  expect(begins).toHaveLength(2);
});

test('nothing moves while it is paused', () => {
  const { game } = begin();
  game.paused = true;
  game.picture(0.05);
  expect(game.world!.step).toBe(0);
});
