import { expect, test } from 'vitest';
import { arenaOf, createWorld, numbers, openGround, type Frame } from '../../../src/sim';
import { Closing } from '../../../src/view/closing';
import type { Quads } from '../../../src/view/quads';

/** Keeps where the pieces between the line and the dark were drawn */
const paper = (): { quads: Quads; inner: { x: number; z: number }[]; count: () => number } => {
  const inner: { x: number; z: number }[] = [];
  let count = 0;
  const quads = { strip: (a: { x: number; z: number }) => { count++; inner.push({ x: a.x, z: a.z }); }, flat: () => count++, facing: () => count++ } as unknown as Quads;
  return { quads, inner, count: () => count };
};

test('nothing is seen before the edge closes, then the line is exactly that of the rules, and it goes after the last kill', () => {
  const world = createWorld({ arena: arenaOf('sands', 8), people: ['a', 'b'], seed: 1 }), closing = new Closing();
  const show = (seconds = 1 / 60): { all: ReturnType<typeof paper>; on: boolean } => { const all = paper(); return { all, on: closing.show({ world, seconds } as Frame, all.quads, all.quads, 1) }; };
  closing.begin();
  expect(show()).toMatchObject({ on: false });
  expect(show().all.count()).toBe(0);
  world.edge = 0.3;
  const { all, on } = show(), open = openGround(world);
  expect(on).toBe(true);
  expect(all.inner[0]!.x).toBeCloseTo(open.x - world.arena.width / 2);
  expect(all.inner[0]!.z).toBeCloseTo(open.y - world.arena.height / 2);
  // All of it fits into what is drawn on the sand and in the air
  world.edge = 0.001;
  expect(show().all.count()).toBeLessThan(700);
  world.edge = numbers.CLOSING.most;
  show();
  world.phase = 'over';
  expect(show(0.1).on).toBe(false);
  for (let i = 0; i < 10; i++) show(0.1);
  expect(show().all.count()).toBe(0);
});
