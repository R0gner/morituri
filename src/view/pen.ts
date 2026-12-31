/**
 * Draws solid things: everything of one shape at once. For every picture anew: begin(), draw() as often as needed, end().
 *
 * An open edge: at(x, y) says where the next things belong to. Whatever is close to an edge is then drawn a second time on the
 * other side by itself, with its shadow. Nobody else has to think about edges.
 */
import { Color, DynamicDrawUsage, InstancedMesh, Matrix4, type BufferGeometry, type MeshStandardMaterial, type Scene } from 'three/webgpu';
import type { Arena } from '../sim';
import { moodOf } from './arenas';
import { openParts } from './arenas/edges';
import { materials, type Model, type Slot } from './models';

/** What sticks out farthest from where somebody stands, in metres and how high that is: a long weapon that strikes, and one held up */
const FARTHEST = [[2.4, 1.3], [0.9, 2.6]] as const;
/** Seen from the middle, whatever is high leans over the edge a little */
const LEANS = 0.25;
const FIRST = 24, WHITE = new Color(1, 1, 1);

/** The sides that are open anywhere, and how close to each something is drawn twice. A low sun throws long shadows, but only to one side. */
interface Openings { left: number; right: number; top: number; bottom: number }
const cachedOpenings = new WeakMap<Arena, Openings>();
function openingsOf(arena: Arena): Openings {
  const known = cachedOpenings.get(arena);
  if (known) return known;
  const parts = openParts(arena), { sun } = moodOf(arena.id);
  /** `falls`: how far the shadow of something one metre high reaches towards this side */
  const near = (along: 'x' | 'y', low: boolean, falls: number): number =>
    parts.some((p) => p.along === along && p.low === low) ? LEANS + Math.max(...FARTHEST.map(([out, high]) => out + high * Math.max(0, falls))) : 0;
  const open: Openings = {
    left: near('y', true, sun.x / sun.y), right: near('y', false, -sun.x / sun.y),
    top: near('x', true, sun.z / sun.y), bottom: near('x', false, -sun.z / sun.y),
  };
  cachedOpenings.set(arena, open);
  return open;
}

interface Pile { mesh: InstancedMesh; count: number; colored: boolean }

/** 0,0 and wherever something at x, y must be seen once more across an open edge. `near`: how far it reaches, if it is not a body with its shadow. */
export function copiesOf(arena: Arena, x: number, y: number, near?: number): [number, number][] {
  const { width, height } = arena, open = openingsOf(arena), xs = [0], ys = [0];
  if (open.left && x < (near ?? open.left)) xs.push(width);
  if (open.right && x > width - (near ?? open.right)) xs.push(-width);
  if (open.top && y < (near ?? open.top)) ys.push(height);
  if (open.bottom && y > height - (near ?? open.bottom)) ys.push(-height);
  return xs.flatMap((dx) => ys.map((dy): [number, number] => [dx, dy]));
}

export class Pen {
  copies: [number, number][] = [[0, 0]];
  /** The camera is close: whatever has a finer model is drawn with that (near.ts) */
  near = false;
  readonly white = WHITE;
  private piles = new Map<BufferGeometry, Pile>();
  private moved = new Matrix4();
  private fresh = new Set<InstancedMesh>();

  constructor(private readonly scene: Scene) {}

  begin(): void { for (const p of this.piles.values()) p.count = 0; }
  at(arena: Arena, x: number, y: number): void { this.copies = copiesOf(arena, x, y); }

  /** The model at this place, in the space of the picture. `color` is for its team part, which may have a place of its own. */
  draw({ model: usual, close }: Slot, matrix: Matrix4, color: Color = WHITE, team = matrix): void {
    const model = (this.near && close) || usual, looks = model.looks ?? materials;
    if (model.plain) this.put(model.plain, looks.plain, matrix, null);
    if (model.team) this.put(model.team, looks.team, team, color);
  }
  /** Goes through the next picture without being seen: whatever it needs to be drawn is there from then on */
  prepare({ plain, team, looks = materials }: Model): void {
    for (const [geometry, material] of [[plain, looks.plain], [team, looks.team]] as const) if (geometry && !this.piles.has(geometry)) {
      const pile = this.pile(geometry, material, FIRST, material === looks.team);
      this.piles.set(geometry, pile);
      this.fresh.add(pile.mesh);
    }
  }

  private put(geometry: BufferGeometry, material: MeshStandardMaterial, matrix: Matrix4, color: Color | null): void {
    let pile = this.piles.get(geometry);
    if (!pile) this.piles.set(geometry, pile = this.pile(geometry, material, FIRST, !!color));
    for (const [dx, dz] of this.copies) {
      if (pile.count === pile.mesh.instanceMatrix.count) pile = this.larger(geometry, pile, material);
      this.moved.copy(matrix);
      this.moved.elements[12] += dx;
      this.moved.elements[14] += dz;
      pile.mesh.setMatrixAt(pile.count, this.moved);
      if (color) pile.mesh.setColorAt(pile.count, color);
      pile.count++;
    }
  }

  end(): void {
    for (const { mesh, count } of this.piles.values()) {
      mesh.visible = count > 0 || this.fresh.delete(mesh);
      mesh.count = count;
      if (!count) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private pile(geometry: BufferGeometry, material: MeshStandardMaterial, most: number, colored: boolean): Pile {
    const mesh = new InstancedMesh(geometry, material, most);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    if (colored) { mesh.setColorAt(0, WHITE); mesh.instanceColor!.setUsage(DynamicDrawUsage); }
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.scene.add(mesh);
    return { mesh, count: 0, colored };
  }
  private larger(geometry: BufferGeometry, old: Pile, material: MeshStandardMaterial): Pile {
    const next = this.pile(geometry, material, old.mesh.instanceMatrix.count * 2, old.colored);
    next.mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array);
    if (old.mesh.instanceColor) next.mesh.instanceColor!.array.set(old.mesh.instanceColor.array);
    next.count = old.count;
    this.scene.remove(old.mesh);
    old.mesh.dispose();
    this.piles.set(geometry, next);
    return next;
  }
}

/** What never moves: every shape once, for walls, stands and people in them */
export function still(slot: Slot, matrices: readonly Matrix4[], { colors, shadow = true }: { colors?: readonly Color[]; shadow?: boolean } = {}): InstancedMesh[] {
  if (!matrices.length) return [];
  const { plain, team } = slot.model;
  return ([[plain, materials.plain], [team, materials.team]] as const).filter(([geometry]) => geometry).map(([geometry, material]) => {
    const mesh = new InstancedMesh(geometry!, material, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    if (material === materials.team) matrices.forEach((_, i) => mesh.setColorAt(i, colors?.[i] ?? WHITE));
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  });
}
