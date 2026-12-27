/**
 * For objects that draw themselves (a figure with bones): the same once more on the other side of an open edge. A twin shares
 * shape, material and bones, so it costs only the drawing. Whatever is drawn with the pen has this already.
 */
import { DetachedBindMode, Matrix4, Mesh, Object3D, SkinnedMesh, type Scene, type EventDispatcher } from 'three/webgpu';
import type { Arena } from '../sim';
import { copiesOf } from './pen';

interface Pair { from: Mesh; to: Mesh }

export class Twins {
  private sets: { root: Object3D; pairs: Pair[] }[] = [];
  private known = 0;

  constructor(private readonly object: Object3D, private readonly scene: Scene) {}

  /** For every picture, after the object has moved. x and y of the rules. */
  show(arena: Arena, x: number, y: number): void {
    const copies = this.object.visible ? copiesOf(arena, x, y).slice(1) : [];
    if (copies.length) this.look();
    while (this.sets.length < copies.length) this.sets.push(this.make());
    if (copies.length) this.object.updateMatrixWorld(true);
    this.sets.forEach(({ root, pairs }, i) => {
      const copy = copies[i];
      root.visible = !!copy;
      if (!copy) return;
      for (const { from, to } of pairs) {
        to.visible = seen(from, this.object);
        if (to instanceof SkinnedMesh) to.matrixWorld.makeTranslation(copy[0], 0, copy[1]);
        else to.matrixWorld.copy(from.matrixWorld).premultiply(MOVE.makeTranslation(copy[0], 0, copy[1]));
      }
    });
  }
  /** Something has been added or taken away, a weapon in the hand for example: begin anew */
  private look(): void {
    let sum = 0;
    this.object.traverse((o) => { if (o instanceof Mesh) sum = (sum * 31 + o.id) % 1e9; });
    if (sum !== this.known) this.close();
    this.known = sum;
  }
  private make(): { root: Object3D; pairs: Pair[] } {
    const root = new Object3D(), pairs: Pair[] = [];
    this.object.traverse((from) => {
      if (!(from instanceof Mesh)) return;
      const to = from instanceof SkinnedMesh ? new SkinnedMesh(from.geometry, from.material) : new Mesh(from.geometry, from.material);
      if (to instanceof SkinnedMesh) {
        // The bones know their place in the world already, so nothing of the own place may be added
        to.bindMode = DetachedBindMode;
        to.bind((from as SkinnedMesh).skeleton, (from as SkinnedMesh).bindMatrix);
        to.bindMatrixInverse.identity();
      }
      to.castShadow = from.castShadow;
      to.receiveShadow = from.receiveShadow;
      to.frustumCulled = false;
      to.matrixAutoUpdate = to.matrixWorldAutoUpdate = false;
      root.add(to);
      pairs.push({ from, to });
    });
    this.scene.add(root);
    return { root, pairs };
  }
  close(): void {
    for (const { root } of this.sets) { this.scene.remove(root); forget(root); }
    this.sets = [];
  }
}
const MOVE = new Matrix4();
/**
 * For everything that is taken out of the scene for good. The new renderer keeps notes about each mesh, with its shape and bones, until the
 * mesh itself says that it is gone. Without this every round leaves a megabyte behind. Shapes and materials stay, they may be shared.
 */
export function forget(object: Object3D): void {
  object.traverse((o) => { (o as unknown as EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' }); });
}
function seen(o: Object3D, until: Object3D): boolean {
  for (let p: Object3D | null = o; p && p !== until; p = p.parent) if (!p.visible) return false;
  return true;
}
