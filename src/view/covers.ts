/**
 * A gate is an open edge between walls, and beyond the walls a little more is seen. There it is dark: whoever goes through a gate is cut
 * by it as by the edge of the picture, and is not seen whole on both sides. Only from above, down there the gate is a gate.
 */
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three/webgpu';
import type { Arena } from '../sim';
import { isOpen, openParts } from './arenas/edges';
import { CUT, MARGIN } from './camera';

/** Metres: higher than everybody with a weapon held up, and as deep as anything is ever seen beyond a wall */
const HIGH = 2.8, DEEP = MARGIN.most + 1;

export class Covers {
  readonly group = new Group();
  private readonly dark = new MeshBasicMaterial({ color: '#24160d', transparent: true, depthWrite: false });

  /** high: how high the camera hangs */
  build(arena: Arena, high: number): void {
    for (const o of this.group.children) (o as Mesh).geometry.dispose();
    this.group.clear();
    // Up there everything is seen farther from the middle, so it lies closer to it
    const closer = (high - HIGH) / (high - CUT);
    for (const { along, low, from, to } of openParts(arena)) {
      if (isOpen(arena, along)) continue;
      const long = along === 'x' ? arena.width : arena.height, deep = along === 'x' ? arena.height : arena.width;
      const middle = ((from + to) / 2 - long / 2) * closer, out = ((deep / 2) * closer + DEEP / 2) * (low ? -1 : 1), wide = (to - from) * closer;
      const mesh = new Mesh(new PlaneGeometry(along === 'x' ? wide : DEEP, along === 'x' ? DEEP : wide).rotateX(-Math.PI / 2), this.dark);
      mesh.position.set(along === 'x' ? middle : out, HIGH, along === 'x' ? out : middle);
      mesh.renderOrder = 100;
      this.group.add(mesh);
    }
  }
  /** close: 0 above, 1 down there */
  show(close: number): void {
    this.dark.opacity = 1 - Math.min(1, close * 3);
    this.group.visible = this.dark.opacity > 0;
  }
}
