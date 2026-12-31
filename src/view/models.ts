/**
 * Models by name. Until a file is there (and as long as it is missing) a simple shape takes its place.
 *
 * Every model is melted into at most two shapes that share one material each: `plain`, and `team`, which takes the colour of a
 * player. Colour goes into the corners, roughness and metalness into one small picture for all. So a sword of four materials is
 * drawn at once, and all swords together (batch.ts).
 */
import { BufferAttribute, BufferGeometry, DataTexture, Mesh, MeshStandardMaterial, Matrix3, NearestFilter, Vector3, type Color, type Matrix4, type Object3D } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** POSES: what the people in the stands can do, as shape keys in their files (art/arena/folk.py) */
export const POSES = ['stand', 'lean', 'clap', 'arms'] as const;

/** looks: only of a fine one, which has pictures of its own instead of the two materials for all */
export interface Model { plain: BufferGeometry | null; team: BufferGeometry | null; points: Readonly<Record<string, Vector3>>; looks?: { plain: MeshStandardMaterial; team: MeshStandardMaterial } }
/** What stands for a name. `model` changes once, when the file has arrived. close: a finer one for a camera that is close (near.ts). */
export interface Slot { name: string; model: Model; real: boolean; close?: Model }

type Look = readonly [r: number, g: number, b: number, rough: number, metal: number];
/** The materials of docs/style.md in linear colours, the same numbers as in art/common.py */
export const LOOKS = {
  iron: [0.72, 0.77, 0.86, 0.35, 0.65], bronze: [0.7, 0.43, 0.19, 0.4, 1], leather: [0.13, 0.048, 0.022, 0.75, 0],
  wood: [0.27, 0.135, 0.06, 0.7, 0], bone: [0.62, 0.5, 0.33, 0.65, 0], cloth: [0.5, 0.42, 0.3, 0.9, 0], skin: [0.52, 0.27, 0.16, 0.6, 0],
  hair: [0.05, 0.028, 0.016, 0.8, 0], gold: [0.9, 0.6, 0.18, 0.3, 1], stone: [0.4, 0.35, 0.28, 0.9, 0], sand: [0.4, 0.26, 0.14, 0.95, 0], team: [1, 1, 1, 0.65, 0],
} as const satisfies Record<string, Look>;
export type LookName = keyof typeof LOOKS;

const PLACES = 32, pixels = new Uint8Array(PLACES * 4).fill(255), known = new Map<string, number>();
const surface = new DataTexture(pixels, PLACES, 1);
surface.minFilter = surface.magFilter = NearestFilter;
surface.needsUpdate = true;
/** Where in the small picture this roughness (green) and metalness (blue) stand */
function placeOf(rough: number, metal: number): number {
  const key = `${rough.toFixed(2)} ${metal.toFixed(2)}`, there = known.get(key);
  if (there !== undefined) return there;
  const i = Math.min(known.size, PLACES - 1);
  known.set(key, i);
  pixels.set([255, Math.round(rough * 255), Math.round(metal * 255), 255], i * 4);
  surface.needsUpdate = true;
  return i;
}
const material = (): MeshStandardMaterial => new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, roughnessMap: surface, metalnessMap: surface });
/** The one material of everything solid. `team` is multiplied with the colour of each instance. */
/** posed: for what has poses (POSES). The same look, but the old renderer remembers one shader for a material, and would look for it again at every turn between a body with poses and a thing without. */
export const materials = { plain: material(), team: material(), posed: material() };

/** A part of a model on its way into one */
export interface Piece { geometry: BufferGeometry; look: Look; matrix?: Matrix4; tint?: number }

/** One shape out of many. Leaves the pieces alone. fine: their places in their own pictures stay. */
function melt(pieces: readonly Piece[], fine = false): BufferGeometry | null {
  if (!pieces.length) return null;
  const count = pieces.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0);
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const index: number[] = [], v = new Vector3(), turn = new Matrix3();
  let first = 0;
  for (const { geometry: g, look, matrix, tint = 1 } of pieces) {
    if (matrix) turn.getNormalMatrix(matrix);
    const at = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color'), own = fine ? g.getAttribute('uv') : null;
    const u = (placeOf(look[3], look[4]) + 0.5) / PLACES;
    for (let i = 0; i < at.count; i++) {
      const j = first + i;
      // A file counts in small steps (art/pack.mjs), so the matrix is for the numbers here and not for those in it
      v.fromBufferAttribute(at, i);
      (matrix ? v.applyMatrix4(matrix) : v).toArray(position, j * 3);
      v.fromBufferAttribute(n, i);
      (matrix ? v.applyMatrix3(turn).normalize() : v).toArray(normal, j * 3);
      color.set([look[0] * tint * (c ? c.getX(i) : 1), look[1] * tint * (c ? c.getY(i) : 1), look[2] * tint * (c ? c.getZ(i) : 1)], j * 3);
      uv.set(own ? [own.getX(i), own.getY(i)] : [u, 0.5], j * 2);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(first + g.index.getX(i));
    else for (let i = 0; i < at.count; i++) index.push(first + i);
    first += at.count;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(position, 3));
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  if (!fine) out.setAttribute('color', new BufferAttribute(color, 3));
  out.setAttribute('uv', new BufferAttribute(uv, 2));
  out.setIndex(index);
  if (pieces.some((p) => p.geometry.morphAttributes['position'])) posed(out, pieces);
  return out;
}

/** The poses of all pieces, as the difference to the shape. Their files have no normals for them, so those are worked out here. */
function posed(out: BufferGeometry, pieces: readonly Piece[]): void {
  const at = out.getAttribute('position'), normal = out.getAttribute('normal'), index = out.index!, { count } = at, v = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  // Corners at one place that look the same way are one, or there would be a line where only the colour changes
  const places = new Map<string, number[]>(), one = Array.from({ length: count }, (_, i) => {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((n) => Math.round(n * 5000)).join(), there = places.get(key) ?? [];
    places.set(key, there);
    const same = there.find((k) => a.fromBufferAttribute(normal, k).dot(b.fromBufferAttribute(normal, i)) > 0.7) ?? i;
    there.push(i);
    return same;
  });
  out.morphTargetsRelative = true;
  const poses = POSES.map((_, pose) => {
    const moves = new Float32Array(count * 3), sums = new Float32Array(count * 3);
    let first = 0;
    for (const { geometry: g, matrix } of pieces) {
      const from = g.morphAttributes['position']?.[pose], n = g.getAttribute('position').count, e = matrix?.elements;
      if (from) for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(from, i);
        // Without its place: it is a difference
        if (e) v.set(e[0] * v.x + e[4] * v.y + e[8] * v.z, e[1] * v.x + e[5] * v.y + e[9] * v.z, e[2] * v.x + e[6] * v.y + e[10] * v.z);
        v.toArray(moves, (first + i) * 3);
      }
      first += n;
    }
    const place = (to: Vector3, i: number): Vector3 => to.fromBufferAttribute(at, i).add(v.fromArray(moves, i * 3));
    for (let t = 0; t < index.count; t += 3) {
      const [i, j, k] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)] as const;
      place(a, i); place(b, j).sub(a); place(c, k).sub(a);
      b.cross(c);
      for (const corner of [i, j, k]) { const s = one[corner]! * 3; sums[s]! += b.x; sums[s + 1]! += b.y; sums[s + 2]! += b.z; }
    }
    const turns = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) v.fromArray(sums, one[i]! * 3).normalize().sub(a.fromBufferAttribute(normal, i)).toArray(turns, i * 3);
    return [new BufferAttribute(moves, 3), new BufferAttribute(turns, 3)] as const;
  });
  out.morphAttributes['position'] = poses.map(([moves]) => moves);
  out.morphAttributes['normal'] = poses.map(([, turns]) => turns);
}

/** A shape made here, from three's simple ones: [geometry, material, how bright] */
export function shape(...parts: readonly (readonly [BufferGeometry, LookName, number?])[]): Model {
  const pieces = (team: boolean): Piece[] => parts.filter(([, look]) => (look === 'team') === team).map(([geometry, look, tint]) => ({ geometry, look: LOOKS[look], tint }));
  const made: Model = { plain: melt(pieces(false)), team: melt(pieces(true)), points: {} };
  for (const [geometry] of parts) geometry.dispose();
  return made;
}

/** '/public/models/sword.glb' to its address, which has a hash in it (deploy/README.md) */
const FILES = import.meta.glob<string>(['/public/models/**/*.glb', '!/public/models/versions/**'], { query: '?url', import: 'default', eager: true });
const slots = new Map<string, Slot>(), loader = new GLTFLoader();
/** Grows with every file that has arrived: whoever has built something out of models builds it anew */
export const arrived = { count: 0 };

/** The model with this name, `arena/wall` for one in a folder. `simple` is drawn until it is there.
 * dyed: the material that takes the colour of each instance. */
export function modelOf(name: string, simple: () => Model, dyed = 'team'): Slot {
  const there = slots.get(name);
  if (there) return there;
  const slot: Slot = { name, model: simple(), real: false };
  slots.set(name, slot);
  void load(name, dyed).then((model) => { if (model && !slot.real) { slot.model = model; slot.real = true; arrived.count++; } });
  return slot;
}
/** Only for the lab: from now on the model in this file has this name, null: that of the game */
export async function another(name: string, file: string | null): Promise<void> {
  const slot = modelOf(name, () => ({ plain: null, team: null, points: {} })), model = await load(name, 'team', file ?? undefined);
  if (!model) return;
  slot.model = model;
  slot.real = true;
  arrived.count++;
}
/** The fine one of a name, for near.ts. null: there is none, or it cannot be loaded. */
export async function closeModel(name: string, file: string): Promise<Model | null> {
  const model = await load(name, 'team', file);
  if (!model?.looks) return null;
  modelOf(name, () => ({ plain: null, team: null, points: {} })).close = model;
  return model;
}
/** The same without a file, only a shape made here */
export function ownShape(name: string, make: () => Model): Slot {
  let slot = slots.get(name);
  if (!slot) slots.set(name, slot = { name, model: make(), real: true });
  return slot;
}

async function load(name: string, dyed: string, file = FILES[`/public/models/${name}.glb`]): Promise<Model | null> {
  if (!file) return null;
  // Without it the simple shape stays: the round goes on
  try { return fromScene((await loader.loadAsync(file)).scene, dyed, name.startsWith('arena/') ? OLD_IRON : 1); } catch { return null; }
}

/** Iron on boxes and gates is duller: the brightest thing in the arena are blades */
const OLD_IRON = 0.34;

function fromScene(scene: Object3D, dyed: string, iron: number): Model {
  const plain: Piece[] = [], team: Piece[] = [], points: Record<string, Vector3> = {};
  scene.updateMatrixWorld(true);
  const looks = fineLooks(scene, dyed);
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) { if (o.name) points[o.name] = o.getWorldPosition(new Vector3()); return; }
    const { name, color, roughness, metalness } = o.material as MeshStandardMaterial, { r, g, b } = color as Color;
    const mine = name === dyed, k = name === 'iron' ? iron : 1;
    (mine ? team : plain).push({ geometry: o.geometry, matrix: o.matrixWorld, look: mine ? LOOKS.team : [r * k, g * k, b * k, roughness, metalness] });
  });
  const model: Model = { plain: melt(plain, !!looks), team: melt(team, !!looks), points };
  return looks ? { ...model, looks } : model;
}
/** A fine one has its pictures along, the same for all of it. The white of what is dyed takes the colour of each instance. */
function fineLooks(scene: Object3D, dyed: string): Model['looks'] {
  const own = new Map<boolean, MeshStandardMaterial>();
  scene.traverse((o) => { if (o instanceof Mesh && (o.material as MeshStandardMaterial).map) own.set((o.material as MeshStandardMaterial).name === dyed, o.material as MeshStandardMaterial); });
  const any = own.get(false) ?? own.get(true);
  if (!any) return undefined;
  const look = (): MeshStandardMaterial => {
    const { map, normalMap, roughnessMap } = any;
    for (const t of [map, normalMap, roughnessMap]) if (t) t.anisotropy = 4;
    return new MeshStandardMaterial({ map, normalMap, roughness: 1, metalness: 1, roughnessMap, metalnessMap: roughnessMap, aoMap: roughnessMap });
  };
  return { plain: look(), team: look() };
}
