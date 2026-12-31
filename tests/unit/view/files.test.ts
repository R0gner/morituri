/** The models are files that load quickly: packed by art/pack.mjs, with no more triangles than docs/style.md allows. What is drawn from close by (src/view/near.ts) has pictures along and limits of its own. */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const MODELS = 'public/models', files = readdirSync(MODELS, { recursive: true }).map(String).filter((name) => name.endsWith('.glb'));
test.each(files)('%s is packed', (name) => {
  const file = readFileSync(`${MODELS}/${name}`), json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { extensionsUsed?: string[]; accessors: { count: number }[]; meshes: { primitives: { indices: number }[] }[] };
  const triangles = json.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + json.accessors[p.indices]!.count / 3, 0), body = name === 'fighter.glb', near = /^versions\/fighter\/[A-C]\.glb$/.test(name), thing = name.endsWith('/near.glb');
  expect(json.extensionsUsed).toContain('KHR_mesh_quantization');
  expect(triangles).toBeLessThanOrEqual(near ? 45000 : body ? 14000 : 7500);
  expect(file.length).toBeLessThan(near ? 2_500_000 : body || thing ? 400_000 : 200_000);
});

/** The numbers of an accessor as they stand in the file, corner by corner */
function read(file: Buffer, json: Packed, index: number): number[][] {
  const { bufferView, byteOffset = 0, componentType, count, type } = json.accessors[index]!, view = json.bufferViews[bufferView]!;
  const wide = type === 'SCALAR' ? 1 : 3, body = 28 + file.readUInt32LE(12) + (view.byteOffset ?? 0) + byteOffset;
  const [size, one] = ({ 5120: [1, (at) => file.readInt8(at)], 5123: [2, (at) => file.readUInt16LE(at)], 5125: [4, (at) => file.readUInt32LE(at)] } as Record<number, [number, (at: number) => number]>)[componentType]!;
  return Array.from({ length: count }, (_, i) => Array.from({ length: wide }, (_, k) => one(body + i * (view.byteStride ?? wide * size) + k * size)));
}
interface Packed {
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number; type: string }[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
  meshes: { primitives: { indices: number; attributes: { POSITION: number; NORMAL: number } }[] }[];
}
const unit = ([x = 0, y = 0, z = 0]: number[]): number[] => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
/**
 * How many corners look away from every triangle they belong to. At a soft edge a corner looks between its triangles, so one of them always
 * goes with it: the least there is in any file is -0.02, at the lip of the gladiator. A number that ran over when it was packed gives -1.
 */
const SOFT = -0.1;
function turned(file: Buffer): number {
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as Packed;
  return json.meshes.flatMap((m) => m.primitives).reduce((sum, { indices, attributes }) => {
    const places = read(file, json, attributes.POSITION), normals = read(file, json, attributes.NORMAL).map(unit), order = read(file, json, indices).map(([i]) => i!);
    const best = new Array<number>(places.length).fill(NaN);
    for (let i = 0; i < order.length; i += 3) {
      const own = order.slice(i, i + 3), [a, b, c] = own.map((n) => places[n]!) as [number[], number[], number[]];
      const u = b.map((v, k) => v - a[k]!) as [number, number, number], v = c.map((w, k) => w - a[k]!) as [number, number, number];
      const out = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      if (!out.some(Boolean)) continue;           // no area, so it looks nowhere
      const [x, y, z] = unit(out) as [number, number, number];
      for (const n of own) { const [p, q, r] = normals[n] as [number, number, number], fits = x * p + y * q + z * r; if (!(best[n]! >= fits)) best[n] = fits; }
    }
    return sum + best.filter((fits) => fits < SOFT).length;
  }, 0);
}
test.each(files)('%s: no normal points into the model', (name) => {
  expect(turned(readFileSync(`${MODELS}/${name}`))).toBe(0);
});
