/** Which gladiator is drawn when the camera is close (src/view/near.ts): never one that is not there yet, and never another one within a shot */
import { BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, PerspectiveCamera, Scene, Texture } from 'three/webgpu';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Figure } from '../../../src/view/fighter';
import { Near } from '../../../src/view/near';
import { Pen } from '../../../src/view/pen';
import type { AnyRenderer } from '../../../src/view/renderer';

const loads = vi.hoisted(() => ({ body: (): Promise<unknown> => Promise.resolve(null), count: 0 }));
vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), fineBody: () => { loads.count++; return loads.body(); } }));
vi.mock('../../../src/view/models', async (original) => ({ ...(await original<object>()), closeModel: async () => null }));

function shape(): unknown {
  const of = (): BufferGeometry => {
    const g = new BufferGeometry();
    for (const [name, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['skinIndex', 4], ['skinWeight', 4]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(3 * wide), wide));
    g.setIndex([0, 1, 2]);
    return g;
  };
  const skin = new MeshStandardMaterial({ name: 'skin', map: new Texture() }), team = new MeshStandardMaterial({ name: 'team' }), part = { geometry: of(), from: 0, long: 3, look: skin };
  return { geometry: of(), team: [0, 0], base: new Float32Array(9), materials: [skin, team], parts: { skin: part, gear: part } };
}
const { makeBones } = await import('../../../src/view/fighter/model');
function figure(): Figure & { seen: boolean } {
  const f = { ready: true, seen: false, dress: (make: (b: ReturnType<typeof makeBones>) => unknown) => { make(makeBones()); }, closely(on: boolean) { f.seen = on; } };
  return f as unknown as Figure & { seen: boolean };
}
const made: string[] = [];
function scenery(count = 2) {
  const renderer = { initTexture() { made.push('picture'); }, compileAsync: async () => { made.push('shaders'); } } as unknown as AnyRenderer;
  const near = new Near(renderer, new Scene(), new PerspectiveCamera(), new Pen(new Scene())), figures = Array.from({ length: count }, figure), colors = figures.map(() => new Color('red'));
  near.begin();
  const go = async (pictures: number, wanted = true, calm = true): Promise<void> => {
    for (let i = 0; i < pictures; i++) { near.next(figures, colors, wanted, calm); await new Promise((done) => setTimeout(done, 1)); }
  };
  return { near, figures, go };
}
beforeEach(() => { made.length = 0; loads.count = 0; loads.body = async () => shape(); });

test('it is ready after some calm pictures, and the camera decides which one is drawn', async () => {
  const { near, figures, go } = scenery();
  await go(1);
  expect(near.ready(figures)).toBe(false);
  await go(40);
  expect(near.ready(figures)).toBe(true);
  expect(made).toContain('shaders');
  expect(figures.map((f) => f.seen)).toEqual([false, false]);
  near.close(true, figures);
  expect(figures.map((f) => f.seen)).toEqual([true, true]);
  near.close(false, figures);
  expect(figures.map((f) => f.seen)).toEqual([false, false]);
});
test('nothing is loaded where it is not wanted', async () => {
  const { near, figures, go } = scenery();
  await go(20, false);
  expect(loads.count).toBe(0);
  expect(near.ready(figures)).toBe(false);
});
test('while people fight it only loads, everything that could be felt waits', async () => {
  const { near, figures, go } = scenery();
  await go(40, true, false);
  expect(loads.count).toBe(1);
  expect(made).toEqual([]);
  expect(near.ready(figures)).toBe(false);
  await go(40);
  expect(near.ready(figures)).toBe(true);
});
test('if it cannot be loaded the gladiator of today stays, and nobody asks again for every picture', async () => {
  loads.body = () => Promise.reject(new Error('gone'));
  const { near, figures, go } = scenery();
  await go(40);
  expect(near.ready(figures)).toBe(false);
  expect(figures.some((f) => f.seen)).toBe(false);
  expect(loads.count).toBe(1);
});
test('whoever stands there in the next round is made anew, without loading again', async () => {
  const { near, figures, go } = scenery();
  await go(40);
  near.begin();
  expect(near.ready(figures)).toBe(false);
  await go(6);
  expect(near.ready(figures)).toBe(true);
  expect(loads.count).toBe(1);
});
