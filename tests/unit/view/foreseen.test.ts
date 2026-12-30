/** Whoever strikes sees whom they will meet a little before, evenly at every picture rate, and is on their way when it comes: nobody jumps to a hit */
import { Color, Vector3, type Matrix4 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { Landing } from '../../../src/landing';
import { createWorld, emptyInput, midway, numbers, remember, stepWorld, type Arena, type Input, type World } from '../../../src/sim';
import { meetingOf } from '../../../src/view/fighter/aim';
import { Figure } from '../../../src/view/fighter/figure';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

const ARENA: Arena = { id: 'test', width: 60, height: 60, walls: [], columns: [], places: [{ x: 10, y: 30 }, { x: 40, y: 30 }, { x: 30, y: 10 }], boxes: [] };
/** One with a sword looks to the right, the other one stands so far in front */
function fight(far: number): World {
  const world = createWorld({ arena: ARENA, people: ['a', 'b', 'c'], seed: 1 }), [f, o] = world.fighters;
  world.phase = 'fight';
  world.nextBox = world.nextSpear = Infinity;
  for (const one of world.fighters) one.state = 'free';
  Object.assign(f!, { x: 30, y: 30, angle: 0, holds: [null, 'sword'] });
  Object.assign(o!, { x: 30 + far, y: 30, angle: Math.PI });
  return world;
}
const inputs = (strikes: boolean, comes: boolean): Input[] => [{ ...emptyInput(), lookX: 1, hand: [false, strikes] }, { ...emptyInput(), lookX: -1, moveX: comes ? -1 : 0 }, emptyInput()];

/** Plays it at so many pictures in a step, and gives everything that was seen of the one who strikes */
function seen(world: World, comes: (step: number) => boolean, parts = 3): { since: number | null; head: Vector3; hit: boolean }[] {
  const landing = new Landing(), figures = world.fighters.map(() => new Figure(new Color())), out: ReturnType<typeof seen> = [];
  for (let step = 0; step < 50; step++) {
    const before = remember(world);
    stepWorld(world, inputs(step === 10, comes(step)));
    for (let part = 1; part <= parts; part++) {
      const blend = part / parts, seconds = numbers.STEP / parts, frame = landing.next({ world, before, blend, slow: 1, seconds, events: part === 1 ? world.events.slice() : [] });
      const now = frame.world.fighters.map((f, i) => midway(ARENA, frame.before.fighters[i], f, blend));
      now.forEach((f, i) => {
        const meets = meetingOf(ARENA, frame.meets!, now, i, f, (1 - blend) * numbers.STEP);
        figures[i]!.show(f, { x: f.x, z: f.y, turn: -f.angle - Math.PI / 2, rise: 0 }, seconds, (1 - blend) * numbers.STEP, { meets });
        if (!i) out.push({ since: meets && meets.since, head: new Vector3().setFromMatrixPosition(figures[0]!.head as Matrix4), hit: world.fighters[0]!.struck.length > 0 });
      });
    }
  }
  return out;
}

test('the time until a blow goes on evenly between two steps', () => {
  const times = seen(fight(1.5), () => false).filter(({ since, hit }) => since !== null && !hit).map(({ since }) => since!);
  expect(times.length).toBeGreaterThan(20);
  for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeCloseTo(numbers.STEP / 3, 5);
});

test('whoever walks into the end of a blow is foreseen as well', () => {
  // When the blow begins they are not in reach yet, but at half of it
  const all = seen(fight(3.3), (step) => step >= 8), first = all.findIndex(({ hit }) => hit), before = all.slice(0, first).filter(({ since }) => since !== null);
  expect(first).toBeGreaterThan(0);
  expect(before.length).toBeGreaterThan(9);
});

test('a body goes on when the hit is known, and does not stand still first', () => {
  const all = seen(fight(1.5), () => false, 1), hit = all.findIndex(({ hit }) => hit), ways = [0, 1, 2].map((i) => all[hit + i]!.head.distanceTo(all[hit + i - 1]!.head));
  // Three pictures for the rest of the way: the one in which it is known is one of them, or more is left for the last one
  expect(ways[0]!).toBeGreaterThan(ways[2]!);
});
