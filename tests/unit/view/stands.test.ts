import { beforeEach, expect, test } from 'vitest';
import { Color, Matrix4, Mesh, PerspectiveCamera } from 'three/webgpu';
import { mood } from '../../../src/mood';
import { ARENAS, arenaOf } from '../../../src/sim';
import { Crowd, row } from '../../../src/view/arenas/crowd';
import { openParts } from '../../../src/view/arenas/edges';
import { Audience, Stands } from '../../../src/view/arenas/solids';
import { inPicture, shapeFor } from '../../../src/view/camera';
import { dice } from '../../../src/view/noise';

const GRADE = { crowd: 1, tiers: 3, bodies: 15 };
const walled = arenaOf('gates', 8), open = arenaOf('sands', 8), { aspect, high } = shapeFor(walled, 16 / 9);
const crowdOf = (stands: Stands): Crowd => (stands as unknown as { crowd: Crowd }).crowd;
/** Everybody is drawn with two shapes: body and clothes */
const drawn = (stands: Stands): number => crowdOf(stands).meshes.reduce((n, m) => n + (m.visible ? m.count : 0), 0) / 2;
const passes = (stands: Stands, seconds: number, camera: PerspectiveCamera | null = null): void => { for (let i = 0; i < seconds * 60; i++) stands.next(1 / 60, false, false, camera); };

beforeEach(() => { mood.level = mood.cheering = 0; });

test('from above only those are drawn who can be seen, and all of them once the camera comes down', () => {
  const stands = new Stands(walled, GRADE, new Color()), all = drawn(stands), at = new Matrix4();
  expect(all).toBeGreaterThan(200);
  expect(all).toBeGreaterThanOrEqual(crowdOf(stands).people.length);
  stands.seenFrom(high, aspect);
  for (let i = 0; i < 3; i++) stands.next(1 / 60, false, true);
  expect(drawn(stands)).toBeLessThan(all * 0.6);
  // Eight bodies would be drawn one after the other: only four are up there
  expect(crowdOf(stands).meshes.filter((m) => m.visible).length).toBeLessThanOrEqual(8);
  expect(drawn(stands)).toBeGreaterThan(20);
  for (const mesh of crowdOf(stands).meshes) for (let i = 0; mesh.visible && i < mesh.count; i++) {
    mesh.getMatrixAt(i, at);
    if (at.elements[15]) expect(inPicture(high, aspect, at.elements[12]!, at.elements[13]! + 1, at.elements[14]!, 0.9)).toBe(true);
  }
  stands.next(1 / 60, false, false);
  expect(drawn(stands)).toBe(all);
});

test('down there only who is in the picture is drawn, close ones in detail, and light bodies alone on weak devices', () => {
  const stands = new Stands(walled, GRADE, new Color()), all = drawn(stands), camera = new PerspectiveCamera(32, 16 / 9, 0.2, 100);
  camera.position.set(0, 1.5, 6);
  camera.lookAt(0, 2, -10);
  passes(stands, 0.1, camera);
  expect(drawn(stands)).toBeGreaterThan(10);
  expect(drawn(stands)).toBeLessThan(all * 0.5);
  const weak = new Stands(walled, { crowd: 0.5, tiers: 2, bodies: 0 }, new Color());
  expect(crowdOf(weak).meshes).toHaveLength(4);
  expect(drawn(weak)).toBeGreaterThan(50);
});

test('the lab shows everybody in detail', () => {
  const lab = new Audience(), { people } = (lab as unknown as { crowd: Crowd }).crowd;
  for (const t of [0.5, 7, 12]) { lab.at(t); expect(people.every((p) => p.near)).toBe(true); }
});

test('around an open arena nothing is drawn from above, after everything has been drawn once', () => {
  const stands = new Stands(open, GRADE, new Color()), seen = (): number => stands.group.children.filter((o) => o instanceof Mesh && o.visible).length;
  const { high: above, aspect: wide } = shapeFor(open, 16 / 9);
  stands.seenFrom(above, wide);
  const all = seen();
  stands.next(1 / 60, false, true);
  expect(seen()).toBe(all);
  for (let i = 0; i < 2; i++) stands.next(1 / 60, false, true);
  expect(seen()).toBe(0);
  stands.next(1 / 60, false, false);
  expect(seen()).toBe(all);
  // From higher up there is more beside it
  stands.seenFrom(above * 1.6, wide);
  for (let i = 0; i < 3; i++) stands.next(1 / 60, false, true);
  expect(seen()).toBeGreaterThan(0);
});

test('at a kill those who are near jump up first, never all at once, and all calm down again', () => {
  const stands = new Stands(walled, GRADE, new Color()), { people } = crowdOf(stands), sit = people.filter((p) => !p.stands && p.row > 0), up = (some = sit): number => some.filter((p) => p.up > 0.5).length / some.length;
  const far = (p: { x: number; z: number }): number => Math.hypot(p.x + 10, p.z + 5), near = sit.filter((p) => far(p) < 7), away = sit.filter((p) => far(p) > 18);
  passes(stands, 1);
  expect(up()).toBe(0);
  stands.cheer(-10, -5, false);
  passes(stands, 0.6);
  expect(up(near)).toBeGreaterThan(0.2);
  expect(up(away)).toBe(0);
  passes(stands, 0.9);
  expect(up()).toBeGreaterThan(0.25);
  expect(up()).toBeLessThan(0.9);
  passes(stands, 5);
  expect(up()).toBe(0);
});

test('they cheer for as long as it is heard, and lean forward when it gets close', () => {
  const stands = new Stands(walled, GRADE, new Color()), { people } = crowdOf(stands), mean = (what: 'arms' | 'lean'): number => people.reduce((n, p) => n + p[what], 0) / people.length;
  passes(stands, 1);
  const calm = mean('lean');
  mood.level = 0.8;
  passes(stands, 2);
  expect(mean('lean')).toBeGreaterThan(calm + 0.3);
  mood.level = 0;
  stands.cheer(0, 0, true);
  mood.cheers(6);
  for (let i = 0; i < 10; i++) { passes(stands, 0.5); if (i > 3) expect(mean('arms')).toBeGreaterThan(0.2); }
  mood.cheering = 0;
  passes(stands, 3);
  expect(mean('arms')).toBeLessThan(0.01);
});

test('nobody has the same body or the same clothes as the one beside them, and there are gaps', () => {
  const { people } = crowdOf(new Stands(walled, GRADE, new Color())), next = people.slice(1).map((p, i) => [people[i]!, p] as const);
  expect(next.filter(([a, b]) => a.kind === b.kind && a.kind !== 'father')).toEqual([]);
  expect(new Set(people.map((p) => p.kind)).size).toBe(8);
  const at = row(0, 100, 1, dice(3)).map((s) => s.at), gaps = at.slice(1).map((x, i) => x - at[i]!);
  expect(Math.min(...gaps)).toBeGreaterThan(0.55);
  expect(gaps.filter((g) => g > 1.1).length).toBeGreaterThan(3);
});

test('in every shape of the window they sit right behind the walls, nobody on the field or in a gate, and no piece of the stand is missing', () => {
  for (const { id } of ARENAS) for (const size of [4, 8]) for (const shape of [4 / 3, 16 / 9, 2340 / 1080, 2.4]) {
    const arena = arenaOf(id, size, shape), where = `${id} ${size} ${shape.toFixed(2)}`, { people } = crowdOf(new Stands(arena, GRADE, new Color())), at = people.map((p) => ({ x: p.x + arena.width / 2, z: p.z + arena.height / 2 }));
    const inside = at.filter(({ x, z }) => x > 0 && z > 0 && x < arena.width && z < arena.height);
    expect(inside.filter(({ x, z }) => !arena.walls.some((r) => x > r.x && x < r.x + r.width && z > r.y && z < r.y + r.height)), where).toEqual([]);
    for (const along of ['x', 'y'] as const) for (const low of [true, false]) {
      const long = along === 'x' ? arena.width : arena.height, deep = along === 'x' ? arena.height : arena.width, holes = openParts(arena).filter((p) => p.along === along && p.low === low);
      const side = at.map(({ x, z }) => ({ at: along === 'x' ? x : z, out: along === 'x' ? z : x })).map((p) => ({ at: p.at, out: low ? -p.out : p.out - deep })).filter((p) => p.out > 0 && p.at > 0 && p.at < long), nearest = Math.min(...side.map((p) => p.out));
      // Beyond an edge that is open from end to end they are farther away
      if (nearest > 1) { expect(nearest, where).toBeGreaterThan(5); expect(holes, where).not.toEqual([]); continue; }
      expect(nearest, where).toBeGreaterThan(0.25);
      const front = side.filter((p) => p.out < 2.3).map((p) => p.at).sort((a, b) => a - b), ends = [0, ...front, long];
      expect(front.filter((x) => holes.some((p) => x > p.from && x < p.to)), where).toEqual([]);
      // Next to each other, or with a gap between two groups, or a gate and half of each post
      for (const [i, x] of ends.slice(1).entries()) { const from = ends[i]!, gate = holes.find((p) => p.from >= from && p.to <= x); expect(x - from - (gate ? gate.to - gate.from : 0), `${where} ${along} ${from.toFixed(1)}`).toBeLessThan(3); }
    }
  }
});
