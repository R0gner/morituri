import { Bone, BufferAttribute, BufferGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, Object3D, Scene, Skeleton, SkinnedMesh, Vector3 } from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { ARENAS, arenaOf, type Arena } from '../../../src/sim';
import { isOpen, openParts } from '../../../src/view/arenas/edges';
import { below, Eye, MARGIN, RIDE, shotAt } from '../../../src/view/camera';
import { shape } from '../../../src/view/models';
import { copiesOf } from '../../../src/view/pen';
import { settings, Watch } from '../../../src/view/settings';
import { Twins } from '../../../src/view/twins';

const sands: Arena = { ...arenaOf('sands', 8), width: 28, height: 15.75 };
const walled: Arena = { ...sands, walls: [{ x: 0, y: 0, width: 10, height: 0.5 }, { x: 14, y: 0, width: 14, height: 0.5 }] };

describe('the camera', () => {
  test.each([['16:9', 1920, 1080], ['16:10', 1280, 800], ['21:9', 2560, 1080], ['a phone', 915, 412]])('all of every arena fits: %s', (_, w, h) => {
    for (const arena of ARENAS.flatMap((a) => [a.small, a.large])) {
      const eye = new Eye();
      eye.fit(arena, w, h);
      eye.next(0, false);
      const corner = new Vector3(arena.width / 2, 0, arena.height / 2).project(eye.camera);
      expect(corner.x).toBeLessThan(1);
      expect(-corner.y).toBeLessThan(1);
      // and it is not smaller than it must be
      const rim = new Vector3(arena.width / 2 + MARGIN[isOpen(arena, 'y') ? 'open' : 'walled'], 0, arena.height / 2 + MARGIN[isOpen(arena, 'x') ? 'open' : 'walled']).project(eye.camera);
      expect(Math.max(rim.x, -rim.y)).toBeCloseTo(1);
    }
  });
  test('says which place is seen at a pixel, the other way round from drawing it', () => {
    const eye = new Eye(), at = new Vector3();
    for (const [w, h] of [[1920, 1080], [915, 412]] as const) {
      eye.fit(sands, w, h);
      eye.next(0, false);
      for (const [x, y] of [[0, 0], [28, 0], [14, 7], [3, 15.75]] as const) for (const height of [0, 1]) {
        at.set(x - sands.width / 2, height, y - sands.height / 2).project(eye.camera);
        const seen = below(eye.camera, sands, at.x, at.y, height)!;
        expect(seen.x).toBeCloseTo(x);
        expect(seen.y).toBeCloseTo(y);
      }
    }
    expect(below(eye.camera, sands, 0, 0, 1000)).toBeNull();
  });
  test('rides down and up again without a jump', () => {
    const eye = new Eye(), before = new Vector3(), looked = new Vector3(), looks = new Vector3();
    eye.fit(sands, 1920, 1080);
    eye.next(0, false);
    const above = eye.camera.position.clone();
    eye.ride({ x: 9, z: -4, round: 2.5, turn: 0.42, far: 5.5 });
    let farthest = 0, turned = 0;
    // In very small steps: a movement gets as small as they are, a cut does not
    for (let i = 0; i < 3000; i++) {
      if (i === 2000) eye.back();
      before.copy(eye.camera.position);
      eye.camera.getWorldDirection(looked);
      eye.next(1 / 1200, false);
      farthest = Math.max(farthest, before.distanceTo(eye.camera.position) / Math.max(5, before.y));
      turned = Math.max(turned, looked.angleTo(eye.camera.getWorldDirection(looks)));
    }
    expect(RIDE.down + RIDE.up).toBeLessThan(2.6);
    expect(farthest).toBeLessThan(0.02);
    expect(turned).toBeLessThan(0.02);
    expect(eye.camera.position.distanceTo(above)).toBeCloseTo(0);
  });
  test('does not stand in a wall for the last kill', () => {
    const { round } = shotAt(sands, 0, -sands.height / 2 + 0.6);
    // The two are at the upper edge: it looks from below
    expect(Math.cos(round)).toBeGreaterThan(0);
    // Two who stand one above the other are seen from the side
    expect(Math.abs(Math.sin(shotAt(sands, 0, 0, Math.PI / 2).round))).toBeGreaterThan(0.8);
  });
});

test('near an edge there is a copy, in a corner there are three', () => {
  expect(copiesOf(sands, 14, 8)).toEqual([[0, 0]]);
  expect(copiesOf(sands, 0.5, 8)).toEqual([[0, 0], [28, 0]]);
  expect(copiesOf(sands, 0.5, 15)).toHaveLength(4);
});
test('where the shadow falls there is a copy earlier, as long as the sun is low', () => {
  // In the sands the sun stands on the left, so the shadows fall to the right
  expect(copiesOf(sands, 3, 8)).toEqual([[0, 0]]);
  expect(copiesOf(sands, 28 - 3, 8)).toEqual([[0, 0], [-28, 0]]);
  expect(copiesOf(sands, 28 - 3, 8, 2)).toEqual([[0, 0]]);
});

test('the open parts of the edges', () => {
  expect(openParts(sands)).toHaveLength(4);
  expect([isOpen(sands, 'x'), isOpen(walled, 'x'), isOpen(walled, 'y')]).toEqual([true, false, true]);
  expect(openParts(walled).filter((p) => p.along === 'x' && p.low)).toEqual([{ along: 'x', low: true, from: 10, to: 14 }]);
});

test('a model of many materials becomes two shapes', () => {
  const { plain, team } = shape([new CylinderGeometry(1, 1, 1, 6), 'iron'], [new CylinderGeometry(1, 1, 1, 6), 'wood'], [new CylinderGeometry(1, 1, 1, 6), 'team']);
  expect(plain!.index!.count).toBe(2 * team!.index!.count);
  expect(new Set(Array.from(plain!.getAttribute('uv').array).filter((_, i) => i % 2 === 0)).size).toBe(2);
});

test('the quality goes down by itself when pictures take too long, and up only when it is chosen', () => {
  const watch = new Watch();
  for (let i = 0; i < 300; i++) expect(watch.next(1 / 60)).toBe('high');
  for (let i = 0; i < 70; i++) watch.next(0.04);
  expect(watch.next(0.04)).toBe('middle');
  for (let i = 0; i < 300; i++) watch.next(1 / 60);
  expect(watch.next(1 / 60)).toBe('middle');
  // Without a graphics chip nobody has to wait two seconds for each grade
  const crawling = new Watch();
  for (let i = 0; i < 3; i++) expect(crawling.next(0.1)).toBe('high');
  expect(crawling.next(0.1)).toBe('low');
  settings.quality = 'low';
  expect(watch.next(1 / 60)).toBe('low');
  settings.quality = 'high';
  expect(watch.next(1 / 60)).toBe('high');
});

test('a screen that shows only 30 pictures per second keeps the best quality', () => {
  const watch = new Watch(), seen = new Set<string>(), wait = (seconds: number, each: number): string => {
    let now = '';
    for (let t = 0; t < seconds; t += each) seen.add(now = watch.next(each));
    return now;
  };
  // It tries all grades once, then it knows
  expect(wait(10, 1 / 30)).toBe('high');
  expect(seen).toEqual(new Set(['high', 'middle', 'low']));
  seen.clear();
  wait(30, 1 / 30);
  expect(seen).toEqual(new Set(['high']));
  // Whoever gains by it stays down, also later
  for (const w of [watch, new Watch()]) {
    let grade = 'high';
    for (let i = 0; i < 900; i++) grade = w.next({ high: 0.045, middle: 0.036, low: 0.024 }[grade]!);
    expect(grade).toBe('low');
  }
});

test('an object with bones has a twin on the other side, in the same pose', () => {
  const geometry = new BufferGeometry(), bone = new Bone(), object = new Object3D(), scene = new Scene();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, 1, 0]), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(4), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0]), 4));
  const skinned = new SkinnedMesh(geometry, new MeshStandardMaterial()), hat = new Mesh(new BufferGeometry(), new MeshStandardMaterial());
  skinned.add(bone);
  skinned.bind(new Skeleton([bone]));
  hat.position.y = 2;
  object.add(skinned, hat);
  scene.add(object);
  object.position.set(-13.5, 0, 1);
  bone.rotation.z = 1;
  const twins = new Twins(object, scene);
  twins.show(sands, 0.5, 8);
  scene.updateMatrixWorld();
  const [twin, second] = scene.children[1]!.children as [SkinnedMesh, Mesh];
  const at = (m: SkinnedMesh): Vector3 => m.applyBoneTransform(0, new Vector3(0, 1, 0)).applyMatrix4(m.matrixWorld);
  const a = at(skinned), b = at(twin);
  expect(b.x - a.x).toBeCloseTo(28);
  expect([b.y, b.z]).toEqual([expect.closeTo(a.y), expect.closeTo(a.z)]);
  expect(second.getWorldPosition(new Vector3()).x).toBeCloseTo(14.5);
  twins.show(sands, 14, 8);
  expect(scene.children[1]!.visible).toBe(false);
});
