/**
 * The thin rim of light around what can be picked up: the same shape a little thicker, only its back sides, without light and shadow.
 * All kinds are one mesh, so it costs one drawing.
 */
import { BackSide, BatchedMesh, BufferAttribute, BufferGeometry, Matrix4, MeshBasicMaterial, type Color, type Object3D } from 'three/webgpu';
import { WEAPON_KINDS, type WeaponKind } from '../../sim';
import type { Model } from '../models';
import { isShield, slotOf } from './kinds';

const THICK = 0.024, DOWN = 0.008, MOST = 64;

/**
 * All points of the model, each moved outwards. Points in one place move together, so that it does not tear at edges. Only to the
 * sides, and a little down (`below`): from above it is around the thing, never in a groove on it.
 */
function thicker({ plain, team }: Model, below: number): BufferGeometry {
  const at: number[] = [], out: number[] = [], normals = new Map<string, [number, number, number]>(), keys: string[] = [], index: number[] = [];
  for (const g of [plain, team]) {
    if (!g) continue;
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), first = keys.length;
    for (let i = 0; i < p.count; i++) {
      const key = [p.getX(i), p.getY(i), p.getZ(i)].map((k) => Math.round(k * 1e4)).join(' '), sum = normals.get(key) ?? [0, 0, 0];
      normals.set(key, [sum[0] + n.getX(i), sum[1] + n.getY(i), sum[2] + n.getZ(i)]);
      keys.push(key);
      at.push(p.getX(i), p.getY(i), p.getZ(i));
      out.push(n.getX(i), n.getY(i), n.getZ(i));
    }
    for (let i = 0; i < g.index!.count; i++) index.push(first + g.index!.getX(i));
  }
  keys.forEach((key, i) => {
    const [x, y, z] = normals.get(key)!, all = Math.hypot(x, y, z) || 1, side = Math.max(Math.hypot(x, y), all * 0.35);
    at[i * 3]! += (x / side) * THICK;
    at[i * 3 + 1]! += (y / side) * THICK;
    at[i * 3 + 2]! += below;
  });
  const shell = new BufferGeometry();
  shell.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  // Not needed for the light, but a batch turns them along and asks for them
  shell.setAttribute('normal', new BufferAttribute(new Float32Array(out), 3));
  shell.setIndex(index);
  return shell;
}

/** Once for each model, also when another view or the next round wants it */
const thick = new WeakMap<Model, BufferGeometry>();
function shellOf(model: Model, kind: WeaponKind): BufferGeometry {
  let shell = thick.get(model);
  if (!shell) thick.set(model, shell = thicker(model, isShield(kind) ? DOWN : -DOWN));
  return shell;
}

export class Rims {
  private readonly material = new MeshBasicMaterial({ side: BackSide });
  private readonly moved = new Matrix4();
  private batch: BatchedMesh | null = null;
  /** Of which models it is made, in the order of WEAPON_KINDS */
  private models: Model[] = [];
  private count = 0;
  private shown = 0;

  constructor(private readonly scene: Object3D) {}

  begin(): void {
    this.count = 0;
    if (!WEAPON_KINDS.every((kind, i) => slotOf(kind).model === this.models[i])) this.build();
  }

  draw(kind: WeaponKind, matrix: Matrix4, color: Color, copies: readonly (readonly [number, number])[]): void {
    const batch = this.batch!;
    for (const [dx, dz] of copies) {
      if (this.count >= MOST) return;
      const i = this.count++;
      this.moved.copy(matrix);
      this.moved.elements[12] += dx;
      this.moved.elements[14] += dz;
      batch.setGeometryIdAt(i, WEAPON_KINDS.indexOf(kind));
      batch.setMatrixAt(i, this.moved);
      batch.setColorAt(i, color);
    }
  }

  end(): void {
    const batch = this.batch!;
    for (let i = Math.min(this.count, this.shown); i < Math.max(this.count, this.shown); i++) batch.setVisibleAt(i, i < this.count);
    this.shown = this.count;
    batch.visible = this.count > 0;
  }

  /** Anew when a model has taken the place of its simple shape */
  private build(): void {
    this.drop();
    this.models = WEAPON_KINDS.map((kind) => slotOf(kind).model);
    const shells = this.models.map((model, i) => shellOf(model, WEAPON_KINDS[i]!)), points = shells.reduce((n, g) => n + g.getAttribute('position').count, 0), corners = shells.reduce((n, g) => n + g.index!.count, 0);
    const batch = this.batch = new BatchedMesh(MOST, points, corners, this.material);
    for (const g of shells) batch.addGeometry(g);
    for (let i = 0; i < MOST; i++) batch.setVisibleAt(batch.addInstance(0), false);
    batch.frustumCulled = batch.perObjectFrustumCulled = batch.sortObjects = false;
    this.scene.add(batch);
  }
  private drop(): void {
    this.shown = 0;
    if (!this.batch) return;
    this.scene.remove(this.batch);
    this.batch.dispose();
  }
  dispose(): void { this.drop(); this.material.dispose(); }
}
