/** The models are files that load quickly: packed by art/pack.mjs, with no more triangles than docs/style.md allows */
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const MODELS = 'public/models', files = readdirSync(MODELS, { recursive: true }).map(String).filter((name) => name.endsWith('.glb'));
test.each(files)('%s is packed', (name) => {
  const file = readFileSync(`${MODELS}/${name}`), json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { extensionsUsed?: string[]; accessors: { count: number }[]; meshes: { primitives: { indices: number }[] }[] };
  const triangles = json.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + json.accessors[p.indices]!.count / 3, 0), body = name === 'fighter.glb';
  expect(json.extensionsUsed).toContain('KHR_mesh_quantization');
  expect(triangles).toBeLessThanOrEqual(body ? 14000 : 7500);
  expect(file.length).toBeLessThan(body ? 400_000 : 200_000);
});
