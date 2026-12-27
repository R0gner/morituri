import { Color } from 'three/webgpu';
import { expect, test } from 'vitest';
import { arenaOf, createWorld, numbers } from '../../../src/sim';
import { filled, marks } from '../../../src/view/marks';
import type { Quads } from '../../../src/view/quads';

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
