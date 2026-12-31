/** The body of the gladiator stays in one piece, and what they wear stays on them */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { Matrix4, Mesh, Texture, Vector3, type MeshStandardMaterial, type Object3D } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, test, vi } from 'vitest';
import type { Shown } from '../../../src/labitem';
import type { Figure } from '../../../src/view/fighter';
import { items } from '../../../src/view/fighter/lab';
import { melt } from '../../../src/view/fighter/model';
import type { OnStage, Moving } from '../../../src/view/labstage';

// Nothing is drawn here: the movements as the lab plays them, without a stage
vi.mock('../../../src/view/labstage', () => ({ onStage: (item: unknown) => item }));
vi.mock('../../../src/view/quads', async () => {
  const { Object3D: Nothing } = await import('three/webgpu'), none = (): number => 0;
  return { Quads: class { mesh = new Nothing(); begin = none; end = none; flat = none; facing = none; strip = none; } };
});
vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

// Pictures need a browser, and only the shape matters here
const noPictures = () => ({ name: 'EXT_texture_webp', loadTexture: () => Promise.resolve(new Texture()) });
const VERSIONS = 'public/models/versions/fighter', versions = existsSync(VERSIONS) ? readdirSync(VERSIONS).filter((name) => name.endsWith('.glb')).map((name) => `${VERSIONS}/${name}`) : [];
test.each(['public/models/fighter.glb', ...versions])('corners of the body at the same place hang on the same bones, whatever they are made of: %s', async (path) => {
  const file = readFileSync(path), scene = await new Promise<Object3D>((done, failed) => { new GLTFLoader().register(noPictures).parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '', (g) => done(g.scene), failed); });
  // As melt() lays them out: one after the other, what is dyed comes last
  const parts: { name: string; count: number }[] = [];
  scene.traverse((o) => { if (o instanceof Mesh) parts.push({ name: (o.material as MeshStandardMaterial).name, count: o.geometry.getAttribute('position').count }); });
  parts.sort((a, b) => Number(a.name === 'team') - Number(b.name === 'team'));
  const made = parts.flatMap(({ name, count }) => Array.from({ length: count }, () => name)), { geometry } = melt(scene), at = geometry.getAttribute('position'), bones = geometry.getAttribute('skinIndex'), weights = geometry.getAttribute('skinWeight');
  const places = new Map<string, { name: string; hangs: number[] }[]>();
  made.forEach((name, i) => {
    if (!['skin', 'hair', 'cloth'].includes(name)) return;
    const hangs = Array.from({ length: 64 }, () => 0), key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => v.toFixed(4)).join();
    for (let k = 0; k < 4; k++) hangs[bones.getComponent(i, k)]! += weights.getComponent(i, k);
    places.set(key, [...(places.get(key) ?? []), { name, hangs }]);
  });
  let seams = 0, worst = 0;
  for (const [first, ...others] of places.values()) for (const other of others) {
    // One skin for all of it has its seams where its picture is cut
    if (other.name !== first!.name || /[A-C]\.glb$/.test(path)) seams++;
    worst = Math.max(worst, ...first!.hangs.map((w, i) => Math.abs(w - other.hangs[i]!)));
  }
  expect(seams).toBeGreaterThan(20);
  expect(worst).toBeLessThan(0.01);
});

test('the crest stays on the helmet, also where the lab follows somebody', () => {
  // It swings, but not by a hand's width
  const shown: Shown = { path: false, helmet: null, color: '#d8402f' }, head = new Vector3(), crest = new Vector3(), place = (v: Vector3, m: Matrix4): Vector3 => v.setFromMatrixPosition(m);
  for (const item of items as unknown as OnStage[]) {
    const played = item.make(shown) as Moving & { figures: readonly Figure[] };
    for (let time = 0.1; time < item.length; time += 0.6) {
      played.at(time);
      for (const f of played.figures) expect(place(head, f.head).distanceTo(place(crest, f.crest)), `${item.id} at ${time.toFixed(2)}`).toBeLessThan(0.1);
    }
  }
}, 20_000);
