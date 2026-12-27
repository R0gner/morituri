import { expect, test } from 'vitest';
import { Color, InstancedMesh, Matrix4, Mesh } from 'three/webgpu';
import { arenaOf } from '../../../src/sim';
import { Stands } from '../../../src/view/arenas/solids';
import { heightFor, inPicture } from '../../../src/view/camera';

const walled = arenaOf('gates', 8), open = arenaOf('sands', 8), aspect = 16 / 9, high = heightFor(walled, aspect);
const crowd = (stands: Stands): InstancedMesh[] => stands.group.children.filter((o): o is InstancedMesh => o instanceof InstancedMesh && !!o.instanceColor);
const total = (meshes: InstancedMesh[]): number => meshes.reduce((n, m) => n + m.count, 0);

test('from above only those are drawn who can be seen, and all of them once the camera comes down', () => {
  const stands = new Stands(walled, { crowd: 1, tiers: 3 }, new Color()), meshes = crowd(stands), all = total(meshes), at = new Matrix4();
  stands.seenFrom(high, aspect);
  expect(total(meshes)).toBe(all);
  for (let i = 0; i < 3; i++) stands.next(1 / 60, false, true);
  expect(total(meshes)).toBeLessThan(all * 0.6);
  expect(total(meshes)).toBeGreaterThan(meshes.length);
  // Nobody of the others is in the picture
  const most = Math.max(...meshes.map((m) => m.instanceMatrix.count));
  for (const mesh of meshes.filter((m) => m.instanceMatrix.count > most / 2)) for (let i = mesh.count; i < mesh.instanceMatrix.count; i++) {
    mesh.getMatrixAt(i, at);
    expect(inPicture(high, aspect, at.elements[12]!, at.elements[13]!, at.elements[14]!, 0.5)).toBe(false);
  }
  stands.next(1 / 60, false, false);
  expect(total(meshes)).toBe(all);
});

test('around an open arena nothing is drawn from above, after everything has been drawn once', () => {
  const stands = new Stands(open, { crowd: 1, tiers: 3 }, new Color()), seen = (): number => stands.group.children.filter((o) => o instanceof Mesh && o.visible).length;
  stands.seenFrom(heightFor(open, aspect), aspect);
  const all = seen();
  stands.next(1 / 60, false, true);
  expect(seen()).toBe(all);
  for (let i = 0; i < 2; i++) stands.next(1 / 60, false, true);
  expect(seen()).toBe(0);
  stands.next(1 / 60, false, false);
  expect(seen()).toBe(all);
  // A window that is much wider than the arena shows more of what is beside it
  stands.seenFrom(heightFor(open, 4), 4);
  for (let i = 0; i < 3; i++) stands.next(1 / 60, false, true);
  expect(seen()).toBeGreaterThan(0);
});
