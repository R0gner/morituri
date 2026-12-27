/** public/models/fighter.glb on a skeleton of its own for each gladiator: one shape, one material, drawn at once. */
import { Bone, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Matrix4, Mesh, MeshStandardMaterial, NearestFilter, Skeleton, SkinnedMesh, Vector3, type InterleavedBufferAttribute } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { NAMES, RESTS, SKIRT } from './bones';
import { FINGER_NAMES, FINGER_RESTS } from './fingers';

/** Joints of the body, the skirt, then the fingers */
const ALL = [...NAMES, 'skirt', ...FINGER_NAMES];

interface Shape { geometry: BufferGeometry; team: readonly [number, number]; base: Float32Array }

/** Its address with the hash, see deploy/README.md */
const ADDRESS = Object.values(import.meta.glob<string>('/public/models/fighter.glb', { query: '?url', import: 'default', eager: true }))[0]!;
/** The body itself, with its shorts: moves with its bones only. They share corners, so nothing of it may hang on the skirt, or it tears at the hip. */
const BODY: ReadonlySet<string> = new Set(['skin', 'hair', 'cloth']);
let shape: Promise<Shape> | null = null;
/** Loads it once. Asked for early, it is there when the round begins. */
export const loadShape = (): Promise<Shape> => (shape ??= from(ADDRESS));
const from = (address: string): Promise<Shape> => new GLTFLoader().loadAsync(address).then(({ scene }) => melt(scene));
/** Only for the lab: whoever is made from now on has the body in this file, null: that of the game */
export async function anotherShape(file: string | null): Promise<void> {
  const next = from(file ?? ADDRESS);
  // A file that cannot be read changes nothing
  await next.then(() => { shape = next; }, () => {});
}

/** Roughness (green) and metalness (blue) of each material stand in one small picture for all */
const PLACES = 16, pixels = new Uint8Array(PLACES * 4).fill(255), surface = new DataTexture(pixels, PLACES, 1);
surface.minFilter = surface.magFilter = NearestFilter;
const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, roughnessMap: surface, metalnessMap: surface, side: DoubleSide });

export function melt(scene: import('three/webgpu').Object3D): Shape {
  const parts: SkinnedMesh[] = [];
  scene.traverse((o) => { if (o instanceof SkinnedMesh) parts.push(o); });
  // What takes the colour of the player comes last
  const isTeam = (m: Mesh): boolean => (m.material as MeshStandardMaterial).name === 'team';
  parts.sort((a, b) => Number(isTeam(a)) - Number(isTeam(b)));
  const count = parts.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0), index: number[] = [];
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), base = new Float32Array(count * 3), uv = new Float32Array(count * 2), bones = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  let first = 0, team = count;
  parts.forEach((m, place) => {
    const g = m.geometry, get = (name: string): BufferAttribute | InterleavedBufferAttribute => g.getAttribute(name), at = get('position'), n = get('normal'), c = get('color'), j = get('skinIndex'), w = get('skinWeight');
    const { color, roughness, metalness } = m.material as MeshStandardMaterial, look = isTeam(m) ? new Color(1, 1, 1) : color, names = m.skeleton.bones.map((b) => ALL.indexOf(b.name));
    pixels.set([255, Math.round(roughness * 255), Math.round(metalness * 255), 255], place * 4);
    if (isTeam(m)) team = Math.min(team, first);
    for (let i = 0; i < at.count; i++) {
      const k = first + i;
      position.set([at.getX(i), at.getY(i), at.getZ(i)], k * 3);
      normal.set([n.getX(i), n.getY(i), n.getZ(i)], k * 3);
      base.set([look.r * (c ? c.getX(i) : 1), look.g * (c ? c.getY(i) : 1), look.b * (c ? c.getZ(i) : 1)], k * 3);
      uv.set([(place + 0.5) / PLACES, 0.5], k * 2);
      bones.set([j.getX(i), j.getY(i), j.getZ(i), j.getW(i)].map((b) => Math.max(0, names[b] ?? 0)), k * 4);
      weights.set([w.getX(i), w.getY(i), w.getZ(i), w.getW(i)], k * 4);
    }
    for (let i = 0; i < g.index!.count; i++) index.push(first + g.index!.getX(i));
    first += at.count;
  });
  // The skirt hangs on a joint of its own, the more the nearer to the hem: only what the body wears, between belt and knee
  for (let k = 0; k < count; k++) {
    const x = position[k * 3]!, y = position[k * 3 + 1]!, body = BODY.has((parts[Math.floor(uv[k * 2]! * PLACES)]!.material as MeshStandardMaterial).name);
    if (body || y > 1.012 || y < 0.68 || Math.abs(x) > 0.36) continue;
    const loose = 0.6 * ((1.012 - y) / 0.3), at = k * 4;
    let least = 0;
    for (let i = 1; i < 4; i++) if (weights[at + i]! < weights[at + least]!) least = i;
    const rest = 1 - weights[at + least]! || 1;
    for (let i = 0; i < 4; i++) weights[at + i]! *= (1 - loose) / rest;
    weights[at + least] = loose;
    bones[at + least] = SKIRT;
  }
  surface.needsUpdate = true;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new BufferAttribute(bones, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
  geometry.setIndex(index);
  return { geometry, team: [team, count], base };
}

/** Bones that are only told where they are in the arena, so the mesh itself always stays at 0,0,0 */
export function makeBones(): Skeleton {
  const bones = ALL.map((name) => { const b = new Bone(); b.name = name; b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
  return new Skeleton(bones, [...RESTS, RESTS[0]!, ...FINGER_RESTS].map((p: Vector3) => new Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
}
export async function makeMesh(skeleton: Skeleton, color: Color): Promise<SkinnedMesh> {
  const { geometry, team: [from, to], base } = await loadShape(), mine = new BufferGeometry(), colors = base.slice();
  for (let i = from; i < to; i++) { colors[i * 3]! *= color.r; colors[i * 3 + 1]! *= color.g; colors[i * 3 + 2]! *= color.b; }
  for (const [name, attribute] of Object.entries(geometry.attributes)) mine.setAttribute(name, attribute);
  mine.setAttribute('color', new BufferAttribute(colors, 3));
  mine.setIndex(geometry.index);
  const mesh = new SkinnedMesh(mine, material);
  mesh.bind(skeleton, new Matrix4());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
