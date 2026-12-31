import { Color, Scene } from 'three/webgpu';
import { expect, test } from 'vitest';
import { arenaOf, createWorld, numbers, remember, type Frame } from '../../../src/sim';
import { Eye } from '../../../src/view/camera';
import { Effects } from '../../../src/view/effects';
import { filled, marks, Marks, onWall } from '../../../src/view/marks';
import type { Quads } from '../../../src/view/quads';
import { browser } from '../../../tools/check/pretended';

test('the mark of the dead: full when they may throw, as large as what the stone hits, and nothing of it once the round is over', () => {
  const world = createWorld({ arena: arenaOf('sands', 8), people: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], seed: 1 }), f = world.fighters[0]!;
  const people = world.fighters.map((p, i) => ({ id: p.person, bot: i > 0 })), colors = world.fighters.map(() => new Color('#2f6fd8'));
  const draw = (): { far: number; alpha: number; count: number } => {
    const out = { far: 0, alpha: 0, count: 0 }, { x, y } = f.mark!;
    const paper = { strip(_a: unknown, _b: unknown, p: { x: number; z: number }, _c: unknown, _color: Color, alpha: number) {
      out.count++;
      out.alpha = Math.max(out.alpha, alpha);
      out.far = Math.max(out.far, Math.hypot(p.x + world.arena.width / 2 - x, p.z + world.arena.height / 2 - y));
    } } as unknown as Quads;
    marks(world, people, colors, { ground: paper, above: paper }, 0);
    return out;
  };
  world.phase = 'fight';
  f.mark = { x: 8, y: 6, again: numbers.AGAIN.four - 4 * numbers.AGAIN.sooner };
  expect(draw().count).toBe(0);
  f.state = 'dead';
  expect(filled(f.mark, 8)).toBe(0);
  const empty = draw();
  expect(Math.abs(empty.far - numbers.STONE.radius.stone - numbers.RADIUS)).toBeLessThan(0.15);
  f.mark.again = 0;
  expect(filled(f.mark, 8)).toBe(1);
  expect(draw().count).toBeGreaterThan(empty.count);
  // Bots are weaker than people
  people[0]!.bot = true;
  expect(draw().alpha).toBeLessThan(0.5);
  world.phase = 'over';
  expect(draw().count).toBe(0);
});

test('all marks fit in Effects quads even with eight dead dark players in corners or on walls, so none blinks out', () => {
  browser();
  const arena = arenaOf('sands', 8);
  const world = createWorld({ arena, people: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], seed: 1 });
  world.phase = 'fight';
  const people = world.fighters.map((p, i) => ({ id: p.person, bot: i > 0 }));
  // Dark colours trigger the extra light rim (worst-case quad count)
  const colors = world.fighters.map(() => new Color('#1a237e'));
  // Place all eight dead marks in open corners (4 copies each!)
  for (const f of world.fighters) Object.assign(f, { state: 'dead', mark: { x: 0.2, y: 0.2, again: 0 } });
  const effects = new Effects(new Scene(), new Eye());
  effects.ground.begin();
  effects.above.begin();
  marks(world, people, colors, effects, 0);
  const drawnGround = effects.ground.end();
  // 7 bots * 4 copies * 120 quads + 1 own * 4 copies * 130 quads = 3880 quads: all must fit without truncation
  expect(drawnGround).toBe(7 * 4 * 120 + 1 * 4 * 130);

  // Also test onWall with all eight in passage (on walls near open edges)
  const passage = createWorld({ arena: arenaOf('passage', 8), people: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], seed: 1 });
  passage.phase = 'fight';
  for (const f of passage.fighters) Object.assign(f, { state: 'dead', mark: { x: 0.2, y: 0.3, again: 0 } });
  expect(onWall(passage.arena, { x: passage.arena.width - 0.1, y: 0.3 })).toBe(true);
  effects.ground.begin();
  effects.above.begin();
  marks(passage, people, colors, effects, 0);
  const drawnAbove = effects.above.end();
  expect(drawnAbove).toBe(7 * 2 * 120 + 1 * 2 * 130);
});

test('Marks blends moving marks smoothly between steps', () => {
  const world = createWorld({ arena: arenaOf('sands', 3), people: ['a', 'b', 'c'], seed: 1 }), f = world.fighters[0]!;
  world.phase = 'fight';
  Object.assign(f, { state: 'dead', mark: { x: 5, y: 5, again: 0 } });
  const people = [{ id: 'a', bot: false }, { id: 'b', bot: true }, { id: 'c', bot: true }];
  const colors = [new Color('#2f6fd8'), new Color('#d8402f'), new Color('#40d82f')];
  const m = new Marks();
  m.begin();
  const center = (frame: Frame): number => {
    let sum = 0, n = 0;
    const paper = { strip(a: { x: number }) { sum += a.x + world.arena.width / 2; n++; } } as unknown as Quads;
    m.show(frame, people, colors, { ground: paper, above: paper }, 0);
    return sum / n;
  };
  const before = remember(world);
  expect(center({ world, before, blend: 1, slow: 1, seconds: 1 / 60, events: [] })).toBeCloseTo(5, 2);
  world.step++;
  f.mark!.x = 5.3;
  expect(center({ world, before, blend: 0.5, slow: 1, seconds: 1 / 120, events: [] })).toBeCloseTo(5.15, 2);
  expect(center({ world, before, blend: 1, slow: 1, seconds: 1 / 120, events: [] })).toBeCloseTo(5.3, 2);
});
