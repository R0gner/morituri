/** Once every person is dead the rules do two steps in a tick. What is seen stays even all the same, and nobody is torn along by it (#68). */
import { Color, Vector3, type Matrix4 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { Landing } from '../../../src/landing';
import { createWorld, emptyInput, midway, numbers, paceOf, remember, restOf, stepWorld, type Arena, type Frame, type Input, type World } from '../../../src/sim';
import { meetingOf } from '../../../src/view/fighter/aim';
import { Figure } from '../../../src/view/fighter/figure';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

const ARENA: Arena = { id: 'test', width: 60, height: 60, walls: [], columns: [], places: [{ x: 10, y: 30 }, { x: 40, y: 30 }, { x: 30, y: 10 }], boxes: [] }, PARTS = 3;
function fight(far: number): World {
  const world = createWorld({ arena: ARENA, people: ['a', 'b', 'c'], seed: 1 }), [f, o] = world.fighters;
  world.phase = 'fight';
  world.nextBox = world.nextSpear = Infinity;
  for (const one of world.fighters) one.state = 'free';
  Object.assign(f!, { x: 30, y: 30, angle: 0, holds: [null, 'sword'] });
  Object.assign(o!, { x: 30 + far, y: 30, angle: Math.PI });
  return world;
}
/** So many ticks of `slow` steps each, three pictures for every tick */
function watch(world: World, slow: number, ticks: number, inputs: (step: number) => Input, see: (frame: Frame, figure: Figure) => void): void {
  const landing = new Landing(), figures = world.fighters.map(() => new Figure(new Color()));
  for (let tick = 0; tick < ticks; tick++) {
    const before = remember(world), events = [];
    for (let i = 0; i < slow; i++) { stepWorld(world, [inputs(tick * slow + i), emptyInput(), emptyInput()]); events.push(...world.events); }
    for (let part = 1; part <= PARTS; part++) {
      const frame = landing.next({ world, before, blend: part / PARTS, slow, seconds: numbers.STEP / PARTS, events: part === 1 ? events : [] }), rest = restOf(frame), pace = paceOf(slow);
      const now = frame.world.fighters.map((f, i) => midway(ARENA, frame.before.fighters[i], f, frame.blend));
      now.forEach((f, i) => figures[i]!.show(f, { x: f.x, z: f.y, turn: -f.angle - Math.PI / 2, rise: 0 }, (numbers.STEP * slow) / PARTS, rest, { pace, meets: meetingOf(ARENA, frame.meets!, now, i, f, rest, pace) }));
      see(frame, figures[0]!);
    }
  }
}
const headOf = (figure: Figure): Vector3 => new Vector3().setFromMatrixPosition(figure.head as Matrix4);

test.each([1, 2])('the time in the picture goes on evenly, %i steps in a tick', (slow) => {
  const times: number[] = [];
  watch(fight(5), slow, 20, () => emptyInput(), (frame) => { times.push(frame.world.step * numbers.STEP - restOf(frame)); });
  for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeCloseTo((numbers.STEP * slow) / PARTS, 6);
});

test('a hit takes as long to be seen at double speed', () => {
  const takes = [1, 2].map((slow) => {
    let known = -1, told = -1, picture = 0;
    watch(fight(1.5), slow, 60, (step) => ({ ...emptyInput(), lookX: 1, hand: [false, step >= 10 && step < 12] }), ({ soon, events }) => {
      if (known < 0 && soon?.some((e) => e.type === 'hit')) known = picture;
      if (told < 0 && events.some((e) => e.type === 'hit')) told = picture;
      picture++;
    });
    expect(known, `${slow}`).toBeGreaterThan(0);
    return told - known;
  });
  expect(Math.abs(takes[1]! - takes[0]!)).toBeLessThanOrEqual(1);
});

test('a throw at double speed does not tear the head along', () => {
  const quickest = [1, 2].map((slow) => {
    let last: Vector3 | null = null, most = 0;
    watch(fight(9), slow, 60, (step) => ({ ...emptyInput(), lookX: 1, throw: [false, step >= 10 && step < 12] }), (_, figure) => { const now = headOf(figure); if (last) most = Math.max(most, now.distanceTo(last)); last = now; });
    return most;
  });
  expect(quickest[1]!).toBeLessThan(quickest[0]! * 1.2);
});

test('whoever turns more than half around while a blow still fades does not flip', () => {
  for (const way of [-1, 1]) {
    const world = fight(9), f = world.fighters[0]!, figure = new Figure(new Color());
    const nose = new Vector3(), last = new Vector3();
    let most = 0;
    for (let step = 0; step < 80; step++) {
      stepWorld(world, [{ ...emptyInput(), lookX: 1, hand: [false, step === 5] }, emptyInput(), emptyInput()]);
      // Out of the blow and right around, quicker than the rules would turn them
      const over = step - 24, turned = over < 0 ? 0 : Math.min(over * 0.4, 4) * way;
      figure.show(over < 0 ? f : { ...f, state: 'free', phase: null, time: over * numbers.STEP }, { x: f.x, z: f.y, turn: -Math.PI / 2 + turned, rise: 0 }, numbers.STEP);
      nose.set(0, 0, -1).transformDirection(figure.head as Matrix4);
      if (step) most = Math.max(most, nose.angleTo(last));
      last.copy(nose);
    }
    expect((most * 180) / Math.PI, `${way}`).toBeLessThan(45);
  }
});
