import { Color, type Vector3 } from 'three/webgpu';
import { expect, it } from 'vitest';
import type { Quads } from '../../../../src/view/quads';
import { Trail } from '../../../../src/view/things/trail';

const size = { width: 20, height: 10 };
interface Strip { x0: number; x1: number; from: number; to: number }
/** Flies to the right at 12 m/s from x, in the space of the picture, and says what is drawn in the end */
function flown(x: number, crossed: number, steps = 30): Strip[] {
  const trail = new Trail(), strips: Strip[] = [];
  for (let i = 0; i <= steps; i++) {
    const at = x + i * 0.2, inside = ((((at + 10) % 20) + 20) % 20) - 10;
    trail.add(i / 60, inside, 1.2, 0, 0, 0, 0.1, 0.4, size);
  }
  const quads = { strip: (a0: Vector3, _b: Vector3, a1: Vector3, _c: Vector3, _d: Color, from: number, to: number, dx = 0) => { strips.push({ x0: a0.x + dx, x1: a1.x + dx, from, to }); } } as unknown as Quads;
  trail.draw(quads, steps / 60, { owner: new Color('red'), crossed, turns: false, wide: 0.2, size });
  return strips;
}
const long = (strips: Strip[]): number => Math.max(...strips.map((s) => s.x1)) - Math.min(...strips.map((s) => s.x0));

it('gets longer and stronger with every edge', () => {
  const [none, two] = [flown(-8, 0), flown(-8, 2)];
  expect(long(two)).toBeGreaterThan(long(none) * 1.5);
  expect(Math.max(...two.map((s) => s.to))).toBeGreaterThan(Math.max(...none.map((s) => s.to)));
});
it('never runs across the arena when it crosses an edge, and is there on both sides', () => {
  const strips = flown(6, 1, 25);                     // ends one metre behind the left edge
  for (const s of strips) expect(Math.abs(s.x1 - s.x0)).toBeLessThan(0.5);
  expect(strips.some((s) => s.x1 < -9 && s.to > 0.3)).toBe(true);
  expect(strips.some((s) => s.x0 > 8 && s.x1 < 10.01 && s.to > 0.05)).toBe(true);
});
it('fades away and is empty then', () => {
  const trail = new Trail(), quads = { strip() {} } as unknown as Quads;
  trail.add(0, 0, 1, 0, 0, 0, 0, 1, size);
  trail.add(0.1, 1, 1, 0, 0, 0, 0, 1, size);
  expect(trail.empty).toBe(false);
  trail.draw(quads, 1, { owner: new Color(), crossed: 0, turns: false, wide: 0.1, size });
  expect(trail.empty).toBe(true);
});
