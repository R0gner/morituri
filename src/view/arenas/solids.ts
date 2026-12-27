/** What stands still: walls, gates and columns out of the arena, and the stands with people around it. */
import { BoxGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, type InstancedMesh } from 'three/webgpu';
import type { Arena, Rect } from '../../sim';
import { BEYOND } from '../ground';
import { modelOf, ownShape, shape, type Model } from '../models';
import { dice } from '../noise';
import { still } from '../pen';

const UP = new Vector3(0, 1, 0);
/** At x, z, turned so that its +Z looks along `turn`, with its own size */
const put = (x: number, y: number, z: number, turn = 0, sx = 1, sy = 1, sz = 1): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(sx, sy, sz));
const box = (w: number, h: number, d: number, y = h / 2, z = 0): BoxGeometry => new BoxGeometry(w, h, d).translate(0, y, z);

const wall = () => modelOf('arena/wall', () => shape([box(2, 1.5, 0.5), 'stone', 0.85], [box(2, 0.12, 0.6, 1.54), 'stone', 1.1]));
const gate = () => modelOf('arena/gate', () => shape([box(0.85, 2.6, 0.8).translate(-1.92, 0, 0), 'stone'], [box(0.85, 2.6, 0.8).translate(1.92, 0, 0), 'stone']));
const column = () => modelOf('arena/column', () => shape([new CylinderGeometry(0.36, 0.4, 3, 16).translate(0, 1.5, 0), 'stone'], [box(0.9, 0.2, 0.9), 'stone', 0.9], [box(0.9, 0.2, 0.9, 2.9), 'stone', 1.1]));
const broken = () => modelOf('arena/columnBroken', () => shape([new CylinderGeometry(0.38, 0.42, 0.9, 12).translate(0, 0.45, 0), 'stone']));
const banner = () => modelOf('arena/banner', () => shape([box(0.08, 3.2, 0.08), 'wood'], [box(0.8, 1.6, 0.04, 2), 'team']));
const torch = () => modelOf('arena/torch', () => shape([box(0.4, 1.6, 0.4), 'stone']));
const block = () => ownShape('block', () => shape([box(1, 1, 1), 'stone', 0.9]));
const steps = () => modelOf('arena/standRow', () => shape(...[0, 1, 2].map((i) => [box(4, 0.5 * (i + 1), 0.8, 0.25 * (i + 1), 0.8 - i * 0.8), 'stone', 0.8] as const)));
const person = (n: number) => modelOf(`arena/spectator${n}`, simplePerson, 'cloth');
const simplePerson = (): Model => shape([new CylinderGeometry(0.16, 0.24, 0.75, 7).translate(0, 0.4, 0), 'team'], [new SphereGeometry(0.13, 7, 6).translate(0, 0.95, 0), 'skin']);

export const TOP = 1.6;

export interface Side { along: 'x' | 'y'; low: boolean; from: number; to: number }
/** The open parts of the four edges */
export function openParts(arena: Arena): Side[] {
  const parts: Side[] = [];
  for (const along of ['x', 'y'] as const) for (const low of [true, false]) {
    const long = along === 'x' ? arena.width : arena.height, deep = along === 'x' ? arena.height : arena.width, line = low ? 0.02 : deep - 0.02;
    const [a, b, w, h] = along === 'x' ? (['x', 'y', 'width', 'height'] as const) : (['y', 'x', 'height', 'width'] as const);
    let from = 0;
    for (const wall of arena.walls.filter((r) => r[b] <= line && r[b] + r[h] >= line).sort((p, q) => p[a] - q[a])) {
      if (wall[a] > from + 0.1) parts.push({ along, low, from, to: wall[a] });
      from = Math.max(from, wall[a] + wall[w]);
    }
    if (from < long - 0.1) parts.push({ along, low, from, to: long });
  }
  return parts;
}

/** Everything of an arena that throws shadows and never moves */
export function solidsOf(arena: Arena): Group {
  const group = new Group(), cx = arena.width / 2, cy = arena.height / 2, walls: Matrix4[] = [], blocks: Matrix4[] = [], seats: Matrix4[] = [];
  const run = (x: number, z: number, long: number, thick: number, turn: number): void => {
    const n = Math.max(1, Math.round(long / 2)), each = long / n;
    for (let i = 0; i < n; i++) {
      const at = (i + 0.5) * each - long / 2;
      walls.push(put(x + Math.cos(turn) * at, 0, z - Math.sin(turn) * at, turn, each / 2, 1, thick / 0.6));
    }
  };
  for (const w of arena.walls) wallOf(w);
  function wallOf({ x, y, width, height }: Rect): void {
    const mx = x + width / 2 - cx, mz = y + height / 2 - cy;
    if (Math.min(width, height) <= 1.2) {
      // Its good side looks to the middle
      if (width >= height) run(mx, mz, width, height, mz > 0 ? Math.PI : 0);
      else run(mx, mz, height, width, mx > 0 ? -Math.PI / 2 : Math.PI / 2);
      return;
    }
    // Too thick for one wall: four around a block
    const t = 0.5, turn = mz > 0 ? Math.PI : 0;
    // and seats on it that look to the middle
    for (let i = 0, n = Math.round((width - 1.2) / 3); i < n; i++) seats.push(put(mx + ((i + 0.5) / n - 0.5) * (width - 1.2), TOP - 0.13, mz - Math.cos(turn) * 0.1, turn, (width - 1.2) / n / 4, 1, (height - 1.3) / 2.4));
    blocks.push(put(mx, 0, mz, 0, width - t, TOP - 0.12, height - t));
    run(mx, mz + height / 2 - t / 2, width, t, 0);
    run(mx, mz - height / 2 + t / 2, width, t, Math.PI);
    run(mx + width / 2 - t / 2, mz, height, t, Math.PI / 2);
    run(mx - width / 2 + t / 2, mz, height, t, -Math.PI / 2);
  }
  const gates = openParts(arena).filter((p) => p.to - p.from <= 6 && p.from > 0.2).map((p) => {
    const middle = (p.from + p.to) / 2, wide = (p.to - p.from) / 3, edge = (p.along === 'x' ? cy : cx) - 0.25, side = p.low ? -edge : edge;
    return p.along === 'x' ? put(middle - cx, 0, side, p.low ? 0 : Math.PI, wide, 0.8, 0.75) : put(side, 0, middle - cy, p.low ? Math.PI / 2 : -Math.PI / 2, wide, 0.8, 0.75);
  });
  const add = (...meshes: InstancedMesh[]): void => { if (meshes.length) group.add(...meshes); };
  add(...still(wall(), walls), ...still(block(), blocks), ...still(gate(), gates), ...still(steps(), seats, { shadow: false }));
  for (const low of [false, true]) {
    const some = arena.columns.filter((c) => c.low === low);
    add(...still(low ? broken() : column(), some.map((c, i) => put(c.x - cx, 0, c.y - cy, i * 1.3, c.radius / 0.45, 1, c.radius / 0.45))));
  }
  return group;
}

const CLOTHES = ['#8d7a5c', '#a99372', '#6f5a41', '#7c4230', '#5e6250', '#8f6a3a', '#b7a78c', '#5b4a52'].map((c) => new Color(c));
/** Higher than a gladiator: whoever leaves through an open edge vanishes below it */
const PODIUM = 2.15, LINTEL = 1.35, DEPTH = 2.4, RISE = 1.35, TIERS = 3, SEATS = [[0.75, 0], [-0.05, 0.45], [-0.85, 0.9]] as const;

/** Rows of stone around the arena, with people on them who jump when somebody falls */
export class Stands {
  readonly group = new Group();
  /** Where fire burns */
  readonly fires: Vector3[];
  private crowd: InstancedMesh[] = [];
  private homes: { at: Matrix4; beat: number }[][] = [];
  private excited = 0;
  private time = 0;

  constructor(arena: Arena, share: number, cloth: Color) {
    const { group } = this, roll = dice(77), rows: Matrix4[] = [], blocks: Matrix4[] = [], front: Matrix4[] = [], people: Matrix4[][] = [[], [], []], colors: Color[][] = [[], [], []];
    const w = arena.width / 2 + BEYOND, h = arena.height / 2 + BEYOND, base = PODIUM;
    for (let tier = 0; tier < TIERS; tier++) {
      const out = tier * DEPTH + DEPTH / 2, y = base + tier * RISE;
      for (const [turn, long, far] of [[0, w, h], [Math.PI, w, h], [Math.PI / 2, h, w], [-Math.PI / 2, h, w]] as const) {
        const all = (long + tier * DEPTH + DEPTH) * 2, n = Math.ceil(all / 4), each = all / n, sin = Math.sin(turn), cos = Math.cos(turn), back = far + out;
        const place = (at: number, deep: number): [number, number] => [cos * at - sin * (back - deep), -sin * at - cos * (back - deep)];
        const [bx, bz] = place(0, 0);
        blocks.push(put(bx, tier ? -0.2 : LINTEL, bz, turn, all, tier ? y + 0.2 : y - LINTEL, DEPTH));
        if (!tier) {
          const [ex, ez] = place(0, DEPTH / 2 - 0.05);
          blocks.push(put(ex, y - 0.1, ez, turn, long * 2 + 0.2, 0.3, 0.42));
          // Blocks in front, on pillars, and dark in between
          for (let i = 0; i < n * 2; i++) { const [px, pz] = place((i + 0.5) * each / 2 - all / 2, DEPTH / 2 - 0.13); front.push(put(px, LINTEL, pz, turn, each / 4, (y - LINTEL) / 1.6, 0.5)); }
          for (let i = 0; i <= n; i++) { const [px, pz] = place(i * each - all / 2, DEPTH / 2 - 0.12); front.push(put(px, 0, pz, turn, 0.3, LINTEL / 1.6 + 0.01, 0.6)); }
        }
        for (let i = 0; i < n; i++) {
          const [x, z] = place((i + 0.5) * each - all / 2, 0);
          rows.push(put(x, y, z, turn, each / 4, 1, 1));
        }
        for (const [deep, up] of SEATS) {
          const half = long + tier * DEPTH + DEPTH / 2 - deep;
          for (let at = -half + 0.4; at < half - 0.3; at += 0.62) {
            if (roll() > 0.86 * share) continue;
            const [x, z] = place(at + (roll() - 0.5) * 0.2, deep + 0.05), kind = Math.floor(roll() * 3);
            people[kind]!.push(put(x, y + up, z, turn + (roll() - 0.5) * 0.7, 1, 0.92 + roll() * 0.2, 1));
            colors[kind]!.push(CLOTHES[Math.floor(roll() * CLOTHES.length)]!);
          }
        }
      }
    }
    for (const r of arena.walls) {
      if (Math.min(r.width, r.height) <= 1.2) continue;
      const mz = r.y + r.height / 2 - arena.height / 2, turn = mz > 0 ? Math.PI : 0, part = (r.height - 1.3) / 2.4;
      for (const [deep, up] of SEATS) for (let x = r.x + 1; x < r.x + r.width - 0.8; x += 0.62) {
        if (roll() > 0.8) continue;
        const kind = Math.floor(roll() * 3);
        people[kind]!.push(put(x - arena.width / 2, TOP - 0.13 + up, mz + Math.cos(turn) * (deep * part - 0.1), turn + (roll() - 0.5) * 0.7));
        colors[kind]!.push(CLOTHES[Math.floor(roll() * CLOTHES.length)]!);
      }
    }
    group.add(...still(block(), blocks, { shadow: false }), ...still(wall(), front, { shadow: false }), ...still(steps(), rows, { shadow: false }));
    people.forEach((matrices, i) => {
      const meshes = still(person(i + 1), matrices, { colors: colors[i]!, shadow: false }), home = matrices.map((at) => ({ at, beat: roll() * 6 }));
      for (const m of meshes) { group.add(m); this.crowd.push(m); this.homes.push(home); }
    });
    this.fires = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => new Vector3(x! * (w - 0.3), 1.72, z! * (h - 0.3)));
    group.add(...still(torch(), this.fires.map(({ x, z }) => put(x, 0, z))));
    const flags = [0.34, 0.66].flatMap((t) => [-1, 1].map((side) => put((t - 0.5) * 2 * w, PODIUM + 0.18, side * (h + 0.16), side < 0 ? 0 : Math.PI, 0.9, 0.75, 0.9)));
    flags.push(...[-1, 1].map((side) => put(side * (w + 0.16), PODIUM + 0.18, 0, side < 0 ? Math.PI / 2 : -Math.PI / 2, 0.9, 0.75, 0.9)));
    group.add(...still(banner(), flags, { colors: flags.map(() => cloth), shadow: false }));
    // Where the sand ends at an open edge it goes into the dark below the stands
    group.add(...doors(arena));
  }

  cheer(much: number): void { this.excited = Math.max(this.excited, much); }
  next(seconds: number): void {
    if (this.excited <= 0) return;
    this.time += seconds;
    this.excited = Math.max(0, this.excited - seconds * 0.6);
    this.crowd.forEach((mesh, i) => {
      const { array } = mesh.instanceMatrix;
      this.homes[i]!.forEach(({ at, beat }, n) => { array[n * 16 + 13] = at.elements[13]! + Math.max(0, Math.sin(this.time * 11 + beat)) * 0.28 * Math.min(1, this.excited); });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }
}

/** Under the stands it is dark, all around */
function doors(arena: Arena): Mesh[] {
  const dark = new MeshBasicMaterial({ color: '#2b1a10' }), w = arena.width / 2 + BEYOND + 0.12, h = arena.height / 2 + BEYOND + 0.12;
  return ([[0, -h, 0, w], [0, h, Math.PI, w], [-w, 0, Math.PI / 2, h], [w, 0, -Math.PI / 2, h]] as const).map(([x, z, turn, half]) => {
    const mesh = new Mesh(new PlaneGeometry(half * 2, 1.7), dark);
    mesh.position.set(x, 0.6, z);
    mesh.rotation.y = turn;
    return mesh;
  });
}
