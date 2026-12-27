import { Object3D, Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { arenaOf } from '../../../src/sim';
import { blended, put } from '../../../src/view/space';

const arena = arenaOf('sands', 2);

test('between two steps over the edge nobody flies through the whole arena', () => {
  const half = blended(arena, { x: arena.width - 0.1, y: 3, angle: 3.1 }, { x: 0.1, y: 3, angle: -3.1 }, 0.5);
  expect(half.x).toBeCloseTo(0);
  expect(Math.cos(half.angle)).toBeCloseTo(-1);
});

test.each([[0, 1, 0], [Math.PI / 2, 0, 1], [Math.PI, -1, 0]])('a model that looks along -Z looks where an angle of %f points', (angle, x, z) => {
  const o = new Object3D();
  put(o, arena, { x: arena.width / 2, y: arena.height / 2, angle });
  o.updateMatrixWorld();
  const looks = new Vector3(0, 0, -1).transformDirection(o.matrixWorld);
  expect([looks.x, looks.z]).toEqual([expect.closeTo(x), expect.closeTo(z)]);
});
