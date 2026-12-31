import { Bone, BufferAttribute, BufferGeometry, CylinderGeometry, Mesh, MeshStandardMaterial, Object3D, Raycaster, Scene, Skeleton, SkinnedMesh, Vector3 } from 'three/webgpu';
import { describe, expect, test, vi } from 'vitest';
import { ARENAS, arenaOf, shapeOf, type Arena, type World } from '../../../src/sim';
import { isOpen, openParts } from '../../../src/view/arenas/edges';
import { below, CUT, Eye, inPicture, MARGIN, pictureIn, RIDE, shapeFor, shotAt } from '../../../src/view/camera';
import { Covers } from '../../../src/view/covers';
import { createMeasure } from '../../../src/view/measure';
import { shape } from '../../../src/view/models';
import { copiesOf } from '../../../src/view/pen';
import { settings, Watch } from '../../../src/view/settings';
import { Twins } from '../../../src/view/twins';

const sands: Arena = { ...arenaOf('sands', 8), width: 28, height: 15.75 };
const walled: Arena = { ...sands, walls: [{ x: 0, y: 0, width: 10, height: 0.5 }, { x: 14, y: 0, width: 14, height: 0.5 }] };

const WINDOWS = [['32:9', 3840, 1080], ['21:9', 2560, 1080], ['19.5:9', 915, 412], ['16:9', 1920, 1080], ['16:10', 1280, 800], ['4:3', 1024, 768]] as const;

/** All of them at 16:9, as online, and in the shape of this window */
const arenasIn = (w: number, h: number): Arena[] => ARENAS.flatMap(({ id }) => [4, 8].flatMap((people) => [arenaOf(id, people), arenaOf(id, people, shapeOf(w, h))]));

/** How much of somebody is seen, 0 to 1: points of a body as they are drawn from above, those outside of the picture and below a cover are not */
function seenOf(arena: Arena, w: number, h: number, x: number, y: number): number {
  const { aspect, high } = shapeFor(arena, w / h), covers = new Covers(), at = new Vector3(), ray = new Raycaster(), eye = new Vector3(0, high, 0);
  covers.build(arena, high);
  covers.group.updateMatrixWorld(true);
  let seen = 0, all = 0;
  for (const [radius, height] of [[0, 1.75], [0.12, 1.7], [0.3, 1.4], [0.35, 1], [0.25, 0.5]] as const) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    at.set(x - arena.width / 2 + Math.cos(a) * radius, height, y - arena.height / 2 + Math.sin(a) * radius);
    ray.set(eye, at.clone().sub(eye).normalize());
    all++;
    if (inPicture(high, aspect, at.x, at.y, at.z, 0) && !ray.intersectObject(covers.group).length) seen++;
  }
  return seen / all;
}
test.each(WINDOWS)('nobody is seen whole on both sides of an open edge, and nobody disappears in it: %s', (_, w, h) => {
  for (const arena of arenasIn(w, h)) for (const { along, from, to } of openParts(arena)) {
    const long = (from + to) / 2, deep = along === 'x' ? arena.height : arena.width;
    for (let off = -1; off <= 1; off += 0.1) {
      const there = [off, deep + off].map((d) => (along === 'x' ? seenOf(arena, w, h, long, d) : seenOf(arena, w, h, d, long)));
      expect(Math.min(...there), `${arena.id} ${along} ${off.toFixed(1)}`).toBeLessThan(0.6);
      expect(there[0]! + there[1]!).toBeGreaterThan(0.5);
      expect(there[0]! + there[1]!).toBeLessThan(1.3);
    }
  }
});

test.each(WINDOWS.slice(1))('an arena in the shape of the window fills it: %s', (_, w, h) => {
  for (const { id } of ARENAS) for (const people of [4, 8]) {
    const { width, height } = pictureIn(arenaOf(id, people, shapeOf(w, h)), w, h), fills = (width * height) / (w * h);
    // The Passage is walled above and below and open beside, so a little of the stands is seen there and nothing beside it
    expect(fills, `${id} ${people}`).toBeGreaterThan(id === 'passage' ? 0.86 : 0.995);
  }
});

describe('the camera', () => {
  test.each(WINDOWS)('all of every arena fits, and an open edge is the edge of the picture: %s', (_, w, h) => {
    for (const arena of arenasIn(w, h)) {
      const eye = new Eye();
      eye.fit(arena, w, h);
      eye.next(0, false);
      const seen = pictureIn(arena, w, h), at = new Vector3();
      expect(seen.width / seen.height).toBeCloseTo(eye.camera.aspect, 1);
      // In the middle, and as large as it can be
      expect(Math.max(seen.width / w, seen.height / h)).toBe(1);
      expect(Math.abs(w - seen.width - seen.left * 2) + Math.abs(h - seen.height - seen.top * 2)).toBeLessThanOrEqual(2);
      for (const [open, half, to] of [[isOpen(arena, 'y'), arena.width / 2, 'x'], [isOpen(arena, 'x'), arena.height / 2, 'y']] as const) {
        const rim = (out: number, high: number): number => Math.abs(at.set(to === 'x' ? half + out : 0, high, to === 'y' ? half + out : 0).project(eye.camera)[to]);
        if (open) expect(rim(0, CUT)).toBeCloseTo(1); else { expect(rim(MARGIN.least, 0)).toBeLessThan(1.0001); expect(rim(MARGIN.most, 0)).toBeGreaterThan(0.9999); }
      }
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

test.each(WINDOWS)('a place becomes a pixel of the picture and not of the window, and the pointer goes the other way: %s', (_, w, h) => {
  vi.stubGlobal('innerWidth', w);
  vi.stubGlobal('innerHeight', h);
  const measure = createMeasure(), { left, top, width, height } = pictureIn(sands, w, h);
  measure.begin({ arena: sands } as World, []);
  const corner = measure.spot(0, 0, CUT), other = measure.spot(sands.width, sands.height, CUT);
  for (const [is, wanted] of [[corner.x, left], [corner.y, top], [other.x, left + width], [other.y, top + height]] as const) expect(Math.abs(is - wanted)).toBeLessThan(1);
  for (const [x, y] of [[1, 2], [14, 7], [27, 15]] as const) {
    const at = measure.spot(x, y, CUT), back = measure.place(at.x, at.y, CUT)!;
    expect(back.x).toBeCloseTo(x);
    expect(back.y).toBeCloseTo(y);
  }
  vi.unstubAllGlobals();
});
