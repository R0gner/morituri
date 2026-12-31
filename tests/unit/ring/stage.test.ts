/** The ring (#lab=ring): the real rules, only that nobody can lose and nothing ends by itself. */
import { expect, test } from 'vitest';
import { ARMS, ARMS_NAMES, RingStage, type Arms } from '../../../src/ring/stage';
import { emptyInput, wrapDelta, type GameEvent, type Input } from '../../../src/sim';

/** Walks up to somebody and strikes again and again */
function fights(ring: RingStage, whom: number, steps: number, done: (e: GameEvent, step: number) => boolean = () => false): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < steps; i++) {
    const world = ring.sure.world!, me = world.fighters[0]!, to = world.fighters[whom]!, [dx, dy] = wrapDelta(world, to.x - me.x, to.y - me.y), far = Math.hypot(dx, dy) || 1, goes = far > 1.3 ? 1 / far : 0;
    const input: Input = { ...emptyInput(), lookX: dx / far, lookY: dy / far, moveX: dx * goes, moveY: dy * goes, strike: far < 1.7 && i % 6 === 0 };
    ring.step(1, input);
    const now = ring.happened();
    events.push(...now);
    if (now.some((e) => done(e, i))) break;
  }
  return events;
}
const kills = (events: GameEvent[]): number => events.filter((e) => e.type === 'death').length;

test('three stand there, one bare and two behind their shields, and hold them towards the player', () => {
  const ring = new RingStage(1);
  ring.step(400, emptyInput());
  const { world } = ring.sure, [me, ...others] = world!.fighters;
  expect(world!.phase).toBe('fight');
  expect(world!.boxes).toEqual([]);
  expect(others.map((f) => [f.holds[0], f.state])).toEqual([[null, 'free'], ['roundShield', 'raise'], ['largeShield', 'raise']]);
  for (const f of others) expect(Math.cos(f.angle - Math.atan2(me!.y - f.y, me!.x - f.x))).toBeGreaterThan(0.99);
});

test('whoever has nothing dies and is there again after two seconds, and it never ends', () => {
  const ring = new RingStage(2);
  expect(kills(fights(ring, 1, 600, (e) => e.type === 'death'))).toBe(1);
  expect(ring.sure.world!.fighters[1]!.state).toBe('dead');
  ring.step(110, emptyInput());
  expect(ring.sure.world!.fighters[1]!.state).toBe('dead');
  ring.step(15, emptyInput());
  expect(ring.sure.world!.fighters[1]).toMatchObject({ state: 'free', holds: [null, null] });
  const more = fights(ring, 1, 1800);
  expect(kills(more)).toBeGreaterThan(4);
  expect(more.some((e) => e.type === 'roundOver' || e.type === 'twoLeft')).toBe(false);
});

test('a shield stops the sword, and an axe or a greatsword only takes it away for a moment', () => {
  const sword = new RingStage(3), blocks = fights(sword, 2, 500);
  expect(blocks.filter((e) => e.type === 'block').length).toBeGreaterThan(3);
  expect(blocks.some((e) => e.type === 'block' && e.perfect)).toBe(false);
  expect(kills(blocks)).toBe(0);
  for (const arms of ['axe', 'greatsword'] as const) {
    const ring = new RingStage(3);
    ring.take(arms);
    fights(ring, 3, 600, (e) => e.type === 'block');
    ring.step(400, emptyInput());
    expect(ring.sure.world!.fighters[3]!.holds[0], arms).toBe('largeShield');
  }
});

test('all of them dead at once is no end either, but the button is, and the ring goes on after it', () => {
  const ring = new RingStage(4), { world } = ring.sure;
  ring.step(30, emptyInput());
  ring.happened();
  for (const f of world!.fighters.slice(1)) world!.leaving.push(f.person);
  ring.step(30, emptyInput());
  expect(world!.phase).toBe('fight');
  expect(ring.happened().map((e) => e.type)).toEqual(expect.arrayContaining(['death']));
  ring.step(200, emptyInput());
  expect(world!.fighters.every((f) => f.state !== 'dead')).toBe(true);
  ring.end();
  ring.step(5, emptyInput());
  expect(ring.sure.world!.phase).toBe('over');
  expect(ring.happened()).toContainEqual(expect.objectContaining({ type: 'roundOver', winner: 0 }));
  // Slowly, then the tally, then it begins anew
  ring.step(600, emptyInput());
  expect(ring.sure.world!.phase).toBe('fight');
  expect(ring.sure.world!.fighters.every((f) => f.state !== 'dead')).toBe(true);
});

test.each(ARMS_NAMES)('the player gets what they choose, and has it again after they have thrown it: %s', (arms: Arms) => {
  const ring = new RingStage(5);
  ring.step(20, emptyInput());
  ring.take(arms);
  expect(ring.sure.world!.fighters[0]!.holds).toEqual(ARMS[arms]);
  for (let i = 0; i < 40; i++) ring.step(1, { ...emptyInput(), lookY: 1, throw: i === 2 });
  expect(ring.sure.world!.fighters[0]!.holds[1]).toBeNull();
  ring.step(400, emptyInput());
  expect(ring.sure.world!.fighters[0]).toMatchObject({ holds: ARMS[arms], state: 'free' });
});
