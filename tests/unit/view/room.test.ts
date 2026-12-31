import { expect, test } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { inside } from '../../../src/view/fighter/room';

/** A shin seen from the grip of a shield: 36 cm long, its upper end nearer to whoever holds it */
const shin = (x: number, y: number): [Vector3, Vector3] => [new Vector3(x, y, 0.02), new Vector3(x + 0.05, y - 0.36, -0.14)];

test('a shield makes way for a leg evenly, also while the leg goes past its rim', () => {
  for (const kind of ['roundShield', 'largeShield'] as const) {
    let last = inside(kind, ...shin(0, -0.1), 0.048), step = 0;
    expect(last, kind).toBeGreaterThan(0.05);
    // Down and out of it, a millimetre at a time
    for (let y = -0.1; y > -0.9; y -= 0.001) { const now = inside(kind, ...shin(0, y), 0.048); step = Math.max(step, Math.abs(now - last)); last = now; }
    expect(last, kind).toBe(0);
    expect(step, kind).toBeLessThan(0.002);
  }
});

test('whatever is behind the shield or beside it does not push it', () => {
  expect(inside('largeShield', new Vector3(0, 0.2, 0.1), new Vector3(0, -0.2, 0.1), 0.05)).toBe(0);
  expect(inside('largeShield', new Vector3(0.4, 0.2, -0.1), new Vector3(0.4, -0.2, -0.1), 0.05)).toBe(0);
  // A stick that points straight at it is as good as one place
  expect(inside('largeShield', new Vector3(0, 0, 0.1), new Vector3(0, 0, -0.07), 0.05)).toBeCloseTo(0.056);
  // Both ends beside it, the middle in it
  expect(inside('largeShield', new Vector3(-0.6, 0, -0.07), new Vector3(0.6, 0, -0.07), 0.05)).toBeCloseTo(0.056);
});
