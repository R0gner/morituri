/** public/models/fighter.glb on a skeleton of its own for each gladiator: one shape, one material, drawn at once. */
import { Bone, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, FrontSide, Matrix4, Mesh, MeshStandardMaterial, NearestFilter, Skeleton, SkinnedMesh, Vector3, type InterleavedBufferAttribute, type Object3D } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LEG, NAMES, RESTS, SKIRT } from './bones';
import { FINGER_NAMES, FINGER_RESTS } from './fingers';

/** Joints of the body, the skirt, then the fingers, and the rest of the skirt */
const ALL = [...NAMES, 'skirt', ...FINGER_NAMES, 'skirt2', 'skirt3', 'skirt4'], MORE = ALL.length - 3;
/** The skirt: in front of the left and the right thigh, behind the left and the right one */
export const SKIRTS = [[SKIRT, MORE], [MORE + 1, MORE + 2]] as const;

/**
 * materials: only of a fine one with pictures of its own (../near.ts), one for each group of the geometry, the last one takes the colour of
 * the player. skin and gear: of a fine one, the bare body alone and all that is worn, parts of the same corners.
 */
export interface Shape { geometry: BufferGeometry; team: readonly [number, number]; base: Float32Array; materials: MeshStandardMaterial[] | null; parts: Readonly<Record<Piece, Part>> | null }
interface Part { geometry: BufferGeometry; from: number; long: number; look: MeshStandardMaterial }
/** Each has a set of pictures. What is dyed belongs to the gear. */
export type Piece = 'skin' | 'gear';

/** Its address with the hash, see deploy/README.md */
const ADDRESS = Object.values(import.meta.glob<string>('/public/models/fighter.glb', { query: '?url', import: 'default', eager: true }))[0]!;
/** The body itself, with its shorts: moves with its bones only. They share corners, so nothing of it may hang on the skirt, or it tears at the hip. */
const BODY: ReadonlySet<string> = new Set(['skin', 'hair', 'cloth']);
let shape: Promise<Shape> | null = null;
/** Loads it once. Asked for early, it is there when the round begins. */
export const loadShape = (): Promise<Shape> => (shape ??= from(ADDRESS));
const from = (address: string): Promise<Shape> => new GLTFLoader().loadAsync(address).then(({ scene }) => melt(scene));
/** A fine one, in many small pieces with a `pause` in between: it comes while people play. Fails if it has no pictures. */
export async function fineBody(address: string, pause: () => Promise<void>): Promise<Shape> {
  const { scene } = await new GLTFLoader().loadAsync(address), melting = pieces(scene);
  for (;;) {
    const { done, value } = melting.next();
    if (done) { if (!value.materials) throw new Error('No pictures'); return value; }
    await pause();
  }
}
/** Only for the lab: whoever is made from now on has the body in this file, null: that of the game */
export async function anotherShape(file: string | null): Promise<void> {
  const next = from(file ?? ADDRESS);
  // A file that cannot be read changes nothing
  await next.then(() => { shape = next; }, () => {});
}

/** Roughness (green) and metalness (blue) of each material stand in one small picture for all */
const PLACES = 16, pixels = new Uint8Array(PLACES * 4).fill(255), surface = new DataTexture(pixels, PLACES, 1);
surface.minFilter = surface.magFilter = NearestFilter;
const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, roughnessMap: surface, metalnessMap: surface, side: DoubleSide, shadowSide: FrontSide });

/** What a fine file brings along as pictures (#80). Its places in them stay, and the colour of the player is multiplied with its own. */
function pictured({ name, color, map, normalMap, roughnessMap }: MeshStandardMaterial): MeshStandardMaterial {
  for (const t of [map, normalMap, roughnessMap]) if (t) t.anisotropy = 4;
  return new MeshStandardMaterial({ name, color, map, normalMap, roughness: 1, metalness: 1, roughnessMap, metalnessMap: roughnessMap, aoMap: roughnessMap, side: DoubleSide, shadowSide: FrontSide });
}
const smooth = (v: number): number => { const t = Math.max(0, Math.min(1, v)); return t * t * (3 - 2 * t); };
/** Which joints a corner of the skirt hangs on, and how much on each. At the side it belongs to one thigh, in the middle to both. In front and behind meet at the side, a little behind the thigh: it goes forward much further than back. */
export function hangsOn(x: number, y: number, z: number): (readonly [number, number])[] {
  const loose = 0.97 * smooth((1.012 - y) / 0.17), right = smooth((x + 0.07) / 0.14), behind = smooth(z / 0.12), all: [number, number][] = [[0, 1 - loose]];
  for (const back of [0, 1] as const) for (const side of [0, 1] as const) all.push([SKIRTS[back][side], loose * (back ? behind : 1 - behind) * (side ? right : 1 - right)]);
  const four = all.sort((a, b) => b[1] - a[1]).slice(0, 4), sum = four.reduce((n, [, w]) => n + w, 0);
  return four.map(([bone, w]) => [bone, w / sum]);
}
export function melt(scene: Object3D): Shape {
  const melting = pieces(scene);
  for (;;) { const { done, value } = melting.next(); if (done) return value; }
}
/** So many corners at once */
const PIECE = 2500;
function* pieces(scene: Object3D): Generator<undefined, Shape> {
  const parts: SkinnedMesh[] = [], bind = new Matrix4(), v = new Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (o instanceof SkinnedMesh) parts.push(o); });
  // What takes the colour of the player comes last
  const isTeam = (m: Mesh): boolean => (m.material as MeshStandardMaterial).name === 'team';
  parts.sort((a, b) => Number(isTeam(a)) - Number(isTeam(b)));
  const count = parts.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0), index: number[] = [];
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), base = new Float32Array(count * 3), uv = new Float32Array(count * 2), bones = new Uint16Array(count * 4), weights = new Float32Array(count * 4);
  const fine = parts.some((m) => (m.material as MeshStandardMaterial).map), materials: MeshStandardMaterial[] = [], groups: [number, number][] = [], bare = new Uint8Array(count);
  let first = 0, team = count;
  for (const [place, m] of parts.entries()) {
    const g = m.geometry, get = (name: string): BufferAttribute | InterleavedBufferAttribute => g.getAttribute(name), at = get('position'), n = get('normal'), c = get('color'), j = get('skinIndex'), w = get('skinWeight');
    const { color, roughness, metalness } = m.material as MeshStandardMaterial, look = isTeam(m) ? new Color(1, 1, 1) : color, names = m.skeleton.bones.map((b) => ALL.indexOf(b.name));
    pixels.set([255, Math.round(roughness * 255), Math.round(metalness * 255), 255], place * 4);
    const pictures = fine ? get('uv') : null;
    if (fine) { groups.push([index.length, g.index!.count]); materials.push(pictured(m.material as MeshStandardMaterial)); }
    if (isTeam(m)) team = Math.min(team, first);
    // The file counts in small steps (art/pack.mjs), and its joints know how far they are
    bind.multiplyMatrices(m.skeleton.bones[0]!.matrixWorld, m.skeleton.boneInverses[0]!);
    for (let i = 0; i < at.count; i++) {
      if (i % PIECE === PIECE - 1) yield;
      const k = first + i;
      v.fromBufferAttribute(at, i).applyMatrix4(bind).toArray(position, k * 3);
      v.fromBufferAttribute(n, i).normalize().toArray(normal, k * 3);
      base.set([look.r * (c ? c.getX(i) : 1), look.g * (c ? c.getY(i) : 1), look.b * (c ? c.getZ(i) : 1)], k * 3);
      uv.set(pictures ? [pictures.getX(i), pictures.getY(i)] : [(place + 0.5) / PLACES, 0.5], k * 2);
      bones.set([j.getX(i), j.getY(i), j.getZ(i), j.getW(i)].map((b) => Math.max(0, names[b] ?? 0)), k * 4);
      weights.set([w.getX(i), w.getY(i), w.getZ(i), w.getW(i)], k * 4);
    }
    for (let i = 0; i < g.index!.count; i++) index.push(first + g.index!.getX(i));
    if (BODY.has((m.material as MeshStandardMaterial).name)) bare.fill(1, first, first + at.count);
    first += at.count;
    yield;
  }
  // The skirt hangs on joints of its own at the hips, one for each thigh in front and behind: only what the body wears, between belt and knee
  for (let k = 0; k < count; k++) {
    const x = position[k * 3]!, y = position[k * 3 + 1]!, z = position[k * 3 + 2]!, body = bare[k] === 1;
    if (body || y > 1.012 || y < 0.68 || Math.abs(x) > 0.36) continue;
    const at = k * 4, four = hangsOn(x, y, z);
    four.forEach(([bone, w], i) => { bones[at + i] = bone!; weights[at + i] = w!; });
  }
  surface.needsUpdate = true;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new BufferAttribute(bones, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
  geometry.setIndex(index);
  groups.forEach(([from, long], i) => geometry.addGroup(from, long, i));
  const [bareSkin] = groups, one = (from: number, long: number, look: MeshStandardMaterial): Part => ({ geometry: partOf(geometry, from, long), from, long, look });
  // The skin comes first in these files, and everything else behind it
  const both = fine && bareSkin && materials[1] && materials[0]!.name === 'skin' ? { skin: one(0, bareSkin[1], materials[0]!), gear: one(bareSkin[1], index.length - bareSkin[1], materials[1]) } : null;
  return { geometry, team: [team, count], base, materials: fine ? materials : null, parts: both };
}

/** The same corners, but only some of the triangles */
function partOf(geometry: BufferGeometry, from: number, long: number): BufferGeometry {
  const part = new BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute);
  part.setIndex(geometry.index);
  part.setDrawRange(from, long);
  return part;
}

const HIPS = LEG.map((j) => RESTS[j]!);
/** Bones that are only told where they are in the arena, so the mesh itself always stays at 0,0,0 */
export function makeBones(): Skeleton {
  const bones = ALL.map((name) => { const b = new Bone(); b.name = name; b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; });
  return new Skeleton(bones, [...RESTS, HIPS[0]!, ...FINGER_RESTS, HIPS[1]!, ...HIPS].map((p: Vector3) => new Matrix4().makeTranslation(-p.x, -p.y, -p.z)));
}
export async function makeMesh(skeleton: Skeleton, color: Color): Promise<SkinnedMesh> {
  const shape = await loadShape(), { geometry, team: [from, to], base } = shape;
  if (shape.materials) return makeFine(shape, skeleton, color);
  const mine = new BufferGeometry(), colors = base.slice();
  for (let i = from; i < to; i++) { colors[i * 3]! *= color.r; colors[i * 3 + 1]! *= color.g; colors[i * 3 + 2]! *= color.b; }
  for (const [name, attribute] of Object.entries(geometry.attributes)) mine.setAttribute(name, attribute);
  mine.setAttribute('color', new BufferAttribute(colors, 3));
  mine.setIndex(geometry.index);
  return onBones(new SkinnedMesh(mine, material), skeleton);
}
/** All of them share one shape and its pictures. Only what is dyed has a material for each colour. */
export function makeFine({ geometry, materials }: Shape, skeleton: Skeleton, color: Color): SkinnedMesh {
  return onBones(new SkinnedMesh(geometry, materials!.map((m) => (m.name === 'team' ? dyed(m, color) : m))), skeleton);
}
/** Something that lies on a fine one */
export function makeLayer({ geometry }: Part, skeleton: Skeleton, look: MeshStandardMaterial): SkinnedMesh {
  const mesh = onBones(new SkinnedMesh(geometry, look), skeleton);
  mesh.castShadow = false;
  return mesh;
}
const dyes = new WeakMap<MeshStandardMaterial, Map<string, MeshStandardMaterial>>();
function dyed(plain: MeshStandardMaterial, color: Color): MeshStandardMaterial {
  const all = dyes.get(plain) ?? new Map<string, MeshStandardMaterial>(), key = color.getHexString();
  dyes.set(plain, all);
  let mine = all.get(key);
  if (!mine) { mine = plain.clone(); mine.color.multiply(color); all.set(key, mine); }
  return mine;
}
function onBones(mesh: SkinnedMesh, skeleton: Skeleton): SkinnedMesh {
  mesh.bind(skeleton, new Matrix4());
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}
