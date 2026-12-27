/** What stands still: walls, gates and columns out of the arena, and the stands with people around it. */
import { Box3, BoxGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, InstancedMesh, type Object3D } from 'three/webgpu';
import type { Arena, Rect } from '../../sim';
import { inPicture } from '../camera';
import { modelOf, ownShape, shape, type Model } from '../models';
import { dice } from '../noise';
import { still } from '../pen';
import type { Grade } from '../settings';
import { isOpen as wideOpen, openParts } from './edges';

const UP = new Vector3(0, 1, 0);
/** At x, z, turned so that its +Z looks along `turn`, with its own size */
const put = (x: number, y: number, z: number, turn = 0, sx = 1, sy = 1, sz = 1): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(sx, sy, sz));
const box = (w: number, h: number, d: number, y = h / 2, z = 0): BoxGeometry => new BoxGeometry(w, h, d).translate(0, y, z);

const wall = () => modelOf('arena/wall', () => shape([box(2, 1.5, 0.5), 'stone', 0.85], [box(2, 0.12, 0.6, 1.54), 'stone', 1.1]));
const gate = () => modelOf('arena/gate', () => shape([box(0.85, 2.6, 0.8).translate(-1.92, 0, 0), 'stone'], [box(0.85, 2.6, 0.8).translate(1.92, 0, 0), 'stone']));
const column = () => modelOf('arena/column', () => shape([new CylinderGeometry(0.36, 0.4, 3, 16).translate(0, 1.5, 0), 'stone'], [box(0.9, 0.2, 0.9), 'stone', 0.9], [box(0.9, 0.2, 0.9, 2.9), 'stone', 1.1]));
const broken = () => modelOf('arena/columnBroken', () => shape([new CylinderGeometry(0.38, 0.42, 0.9, 12).translate(0, 0.45, 0), 'stone']));
const portcullis = () => modelOf('arena/portcullis', () => shape(...[-1.2, -0.6, 0, 0.6, 1.2].map((x) => [box(0.07, 2.1, 0.07).translate(x, 0, 0), 'iron'] as const)));
const banner = () => modelOf('arena/banner', () => shape([box(0.08, 3.2, 0.08), 'wood'], [box(0.8, 1.6, 0.04, 2), 'team']));
const torch = () => modelOf('arena/torch', () => shape([box(0.4, 1.6, 0.4), 'stone']));
const block = () => ownShape('block', () => shape([box(1, 1, 1), 'stone', 0.9]));
const steps = () => modelOf('arena/standRow', () => shape(...[0, 1, 2].map((i) => [box(4, 0.5 * (i + 1), 0.8, 0.25 * (i + 1), 0.8 - i * 0.8), 'stone', 0.8] as const)));
const person = (n: number) => modelOf(`arena/spectator${n}`, simplePerson, 'cloth');
const simplePerson = (): Model => shape([new CylinderGeometry(0.16, 0.24, 0.75, 7).translate(0, 0.4, 0), 'team'], [new SphereGeometry(0.13, 7, 6).translate(0, 0.95, 0), 'skin']);
/** One by one, for the lab */
export const OBJECTS = { wall, gate, portcullis, column, columnBroken: broken, banner, torch, standRow: steps, spectator1: () => person(1), spectator2: () => person(2), spectator3: () => person(3) } as const;

export const TOP = 1.6;
/** Walls throw their shadow as if they were only so high: otherwise a low sun would leave half of the arena in the dark */
const SHADE = 0.75;
/** Is not in the picture, only its shadow is */
const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/** Everything of an arena that throws shadows and never moves */
export function solidsOf(arena: Arena): Group {
  const group = new Group(), cx = arena.width / 2, cy = arena.height / 2, walls: Matrix4[] = [], blocks: Matrix4[] = [], seats: Matrix4[] = [], casters: Matrix4[] = [];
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
    casters.push(put(mx, 0, mz, 0, width, SHADE, height));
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
  for (const g of gates) for (const side of [-1, 1]) casters.push(g.clone().multiply(put(side * 1.92, 0, 0, 0, 0.85, SHADE * 1.6, 0.8)));
  const add = (...meshes: InstancedMesh[]): void => { if (meshes.length) group.add(...meshes); };
  const flat = { shadow: false };
  add(...still(wall(), walls, flat), ...still(block(), blocks, flat), ...still(gate(), gates, flat), ...still(steps(), seats, flat));
  for (const mesh of still(block(), casters)) { mesh.material = unseen; mesh.receiveShadow = false; add(mesh); }
  for (const low of [false, true]) {
    const some = arena.columns.filter((c) => c.low === low);
    add(...still(low ? broken() : column(), some.map((c, i) => put(c.x - cx, 0, c.y - cy, i * 1.3, c.radius / 0.45, 1, c.radius / 0.45))));
  }
  return group;
}

const CLOTHES = ['#8d7a5c', '#a99372', '#6f5a41', '#7c4230', '#5e6250', '#8f6a3a', '#b7a78c', '#5b4a52'].map((c) => new Color(c));
/** Every tier is so deep and so much higher. The first one stands right behind the walls, only where there are any. The second one goes
 *  all around. Beyond an open edge it stands so much farther away that even a wide screen shows nothing but sand there. */
const FARTHER = 3.4;
const DEPTH = 2.4, RISE = 1.35, FRONT = TOP - 0.05, LINTEL = 2;
const SEATS = [[0.75, 0], [-0.05, 0.45], [-0.85, 0.9]] as const;

interface Life { at: Matrix4; beat: number; color: Color }
/** Metres beside the picture: as wide as somebody is, and as far as a hit shakes the camera */
const BESIDE = 1.5;

/** Rows of stone around the arena, with people on them who never sit quite still and jump up when somebody falls */
export class Stands {
  readonly group = new Group();
  /** Bars in the openings below the seats. From above nobody sees them, so they are only there for the last kill. */
  readonly bars = new Group();
  /** Where fire burns */
  readonly fires: Vector3[] = [];
  /** Those who are seen from above come first, and are so many (`few`) */
  private crowd: { meshes: InstancedMesh[]; homes: Life[]; few: number }[] = [];
  /** Everything else around the field, and whether any of it is seen from above */
  private readonly around: { mesh: Mesh; seen: boolean }[] = [];
  private above = false;
  /** Pictures from above. The first ones show everything, so that no shader has to be made in the middle of the way down. */
  private pictures = 0;
  private flags: { mesh: InstancedMesh; homes: Life[] }[] = [];
  private excited = 0;
  /** 1: they have been told to stand, stands: how far they are up */
  private up = 0;
  private standing = 0;
  private time = 0;
  private waited = 0;
  private turns = 0;

  constructor(arena: Arena, { crowd: share, tiers }: Pick<Grade, 'crowd' | 'tiers'>, cloth: Color) {
    const { group } = this, roll = dice(77), rows: Matrix4[] = [], blocks: Matrix4[] = [], front: Matrix4[] = [], flags: Matrix4[] = [], bars: Matrix4[] = [], people: Matrix4[][] = [[], [], []], colors: Color[][] = [[], [], []];
    const w = arena.width / 2, h = arena.height / 2, open = openParts(arena);
    const seat = (x: number, y: number, z: number, turn: number): void => {
      if (roll() > 0.86 * share) return;
      const kind = Math.floor(roll() * 3);
      people[kind]!.push(put(x, y, z, turn + (roll() - 0.5) * 0.7, 1, 0.92 + roll() * 0.2, 1));
      colors[kind]!.push(CLOTHES[Math.floor(roll() * CLOTHES.length)]!);
    };
    const gaps = { x: wideOpen(arena, 'x') ? FARTHER : 0, y: wideOpen(arena, 'y') ? FARTHER : 0 };
    /** Four sides, seen from the middle. `along` goes to the right of whoever sits there. */
    for (const [turn, long, edge, gap, next] of [[0, w, h, gaps.x, gaps.y], [Math.PI, w, h, gaps.x, gaps.y], [Math.PI / 2, h, w, gaps.y, gaps.x], [-Math.PI / 2, h, w, gaps.y, gaps.x]] as const) {
      const far = edge + gap, sin = Math.sin(turn), cos = Math.cos(turn), place = (along: number, out: number): [number, number] => [cos * along - sin * (far + out), -sin * along - cos * (far + out)];
      const isOpen = (along: number): boolean => {
        const [x, z] = place(along, -gap), onX = Math.abs(cos) > 0.5;
        return open.some((p) => (p.along === 'x') === onX && p.low === ((onX ? z : x) < 0) && (onX ? x + w : z + h) > p.from && (onX ? x + w : z + h) < p.to);
      };
      for (let tier = 0; tier < tiers; tier++) {
        const half = long + (tier ? next : 0) + tier * DEPTH, y = FRONT + tier * RISE, n = tier ? Math.ceil((half * 2) / 4) : Math.round(half), each = (half * 2) / n, middle = tier * DEPTH + DEPTH / 2;
        for (let i = 0; i < n; i++) {
          const along = (i + 0.5) * each - half;
          if (!tier && (isOpen(along - each * 0.4) || isOpen(along + each * 0.4))) continue;
          const [x, z] = place(along, middle), from = tier === 1 ? LINTEL : -0.2;
          blocks.push(put(x, from, z, turn, each, y - from, DEPTH));
          rows.push(put(x, y, z, turn, each / 4, 1, 1));
          for (const [deep, up] of SEATS) for (let at = along - each / 2 + 0.3; at < along + each / 2 - 0.1; at += 0.62) seat(...at3(place(at + (roll() - 0.5) * 0.2, middle - deep), y + up), turn);
          if (tier !== 1) continue;
          // Blocks in front, on pillars, and dark in between
          for (const part of [-0.25, 0.25]) { const [bx, bz] = place(along + part * each, DEPTH + 0.13); front.push(put(bx, LINTEL, bz, turn, each / 4, (y - LINTEL) / 1.6, 0.5)); }
          const [gx, gz] = place(along, DEPTH + 0.28);
          bars.push(put(gx, 0, gz, turn, (each - 0.5) / 3, LINTEL / 2.1, 1));
          const [px, pz] = place(along - each / 2, DEPTH + 0.12);
          front.push(put(px, 0, pz, turn, 0.3, LINTEL / 1.6 + 0.01, 0.6));
        }
      }
      if (!gap) for (const along of long > h ? [-0.36 * long, 0.36 * long] : [-0.5 * long, 0.5 * long]) {
        const [x, z] = isOpen(along) ? place(along, DEPTH + 0.2) : place(along, 0.12);
        flags.push(put(x, isOpen(along) ? FRONT + RISE : FRONT, z, turn, 0.95, 0.8, 0.95));
      }
    }
    // Seats on walls that are as thick as a house
    for (const r of arena.walls) {
      if (Math.min(r.width, r.height) <= 1.2) continue;
      const mz = r.y + r.height / 2 - h, turn = mz > 0 ? Math.PI : 0, part = (r.height - 1.3) / 2.4;
      for (const [deep, up] of SEATS) for (let x = r.x + 1; x < r.x + r.width - 0.8; x += 0.62) seat(x - w, TOP - 0.13 + up, mz + Math.cos(turn) * (deep * part - 0.1), turn);
    }
    const flat = { shadow: false };
    group.add(...still(block(), blocks, flat), ...still(wall(), front, flat), ...still(steps(), rows, flat), this.bars);
    this.bars.add(...still(portcullis(), bars, flat));
    const alive = (home: readonly Matrix4[], colors: readonly Color[]): Life[] => home.map((at, i) => ({ at, beat: roll() * 6.28, color: colors[i] ?? cloth }));
    people.forEach((matrices, i) => {
      const homes = alive(matrices, colors[i]!), meshes = still(person(i + 1), matrices, { colors: colors[i]!, shadow: false });
      group.add(...meshes);
      this.crowd.push({ meshes, homes, few: homes.length });
    });
    const homes = alive(flags, []);
    for (const mesh of still(banner(), flags, { colors: flags.map(() => cloth), shadow: false })) { group.add(mesh); this.flags.push({ mesh, homes }); }
    // A fire on the wall at each corner. Where a corner is open nothing stands in the way.
    const lights = [[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([x, z]) => {
      const walled = arena.walls.some((r) => (x! < 0 ? r.x <= 0.1 : r.x + r.width >= arena.width - 0.1) && (z! < 0 ? r.y <= 0.1 : r.y + r.height >= arena.height - 0.1));
      if (!walled) return [];
      const at = put(x! * (w - 0.2), TOP - 0.75, z! * (h - 0.2));
      this.fires.push(new Vector3(0, 1.7, 0).applyMatrix4(at));
      return [at];
    });
    group.add(...still(torch(), lights, flat), ...doors(arena, gaps));
    const crowd = new Set<Object3D>(this.crowd.flatMap((c) => c.meshes));
    for (const o of group.children) if (o instanceof Mesh && !crowd.has(o)) this.around.push({ mesh: o, seen: true });
  }

  /** All stand up, and stay up for as long as this is called for every picture */
  rise(): void { this.up = 1; this.cheer(0.45); }
  cheer(much: number): void { this.excited = Math.max(this.excited, much); }
  /** From above only the first rows are in the picture, if any. The others are neither moved nor drawn until the camera comes down. */
  seenFrom(high: number, aspect: number): void {
    for (const c of this.crowd) {
      const seen = ({ at: { elements: e } }: Life): boolean => inPicture(high, aspect, e[12]!, e[13]! + 1, e[14]!, BESIDE);
      const first = c.homes.filter(seen);
      c.few = first.length;
      c.homes = [...first, ...c.homes.filter((h) => !seen(h))];
      for (const mesh of c.meshes) {
        c.homes.forEach(({ at, color }, i) => { mesh.setMatrixAt(i, at); if (mesh.instanceColor) mesh.setColorAt(i, color); });
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    for (const a of this.around) a.seen = boxesOf(a.mesh).some((box) => inPicture(high, aspect, beside(box.min.x, box.max.x), box.min.y, beside(box.min.z, box.max.z), 0.5));
    this.show(this.above);
  }
  private show(above: boolean): void {
    this.above = above;
    for (const { meshes, few, homes } of this.crowd) for (const mesh of meshes) { mesh.count = above ? few : homes.length; mesh.visible = mesh.count > 0; }
    for (const { mesh, seen } of this.around) mesh.visible = seen || !above;
  }
  /** calm: only when somebody falls, to save time. above: seen from high up, not from down there. */
  next(passed: number, calm: boolean, above: boolean): void {
    const far = above && ++this.pictures > 2, turned = far !== this.above;
    if (turned) this.show(far);
    // Every third picture is enough for people far away, and each time all of them are written and sent anew
    this.waited += passed;
    if (++this.turns % 3 && !turned) return;
    const seconds = this.waited;
    this.waited = 0;
    this.time += seconds;
    const { time } = this, wild = Math.min(1, this.excited);
    this.excited = Math.max(0, this.excited - seconds * 0.6);
    this.standing += (this.up - this.standing) * Math.min(1, seconds * 5);
    this.up = 0;
    for (const { mesh, homes } of this.flags) {
      const { array } = mesh.instanceMatrix;
      homes.forEach(({ at, beat }, n) => {
        // The wind leans it and swings it round a little: its second row of numbers is the way up, the third its face
        const lean = 0.05 * Math.sin(time * 1.7 + beat) + 0.03 * Math.sin(time * 4.3 + beat * 2), e = at.elements;
        for (const k of [0, 2]) { array[n * 16 + 4 + k] = e[4 + k]! + e[8 + k]! * lean; array[n * 16 + k] = e[k]! + e[8 + k]! * lean * 2.2; }
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (calm && !wild && this.standing < 0.01 && !turned) return;
    for (const { meshes, homes } of this.crowd) for (const mesh of meshes) {
      const { array } = mesh.instanceMatrix, { count } = mesh;
      for (let n = 0; n < count; n++) {
        const { at, beat } = homes[n]!;
        // Now and then somebody moves, not all at once
        const stirs = Math.max(0, Math.sin(time * 0.7 + beat * 3) - 0.4), i = n * 16, e = at.elements;
        array[i + 12] = e[12]! + Math.sin(time * 3.1 + beat) * stirs * 0.09;
        array[i + 13] = e[13]! + Math.abs(Math.sin(time * 2.3 + beat)) * stirs * 0.06 + Math.max(0, Math.sin(time * 11 + beat)) * 0.3 * wild + this.standing * 0.28;
        array[i + 14] = e[14]! + Math.cos(time * 2.7 + beat) * stirs * 0.06;
      }
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
}
/** Where a mesh is, or each one of many */
function boxesOf(mesh: Mesh): Box3[] {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox!, at = new Matrix4();
  if (mesh instanceof InstancedMesh) return Array.from({ length: mesh.count }, (_, i) => { mesh.getMatrixAt(i, at); return box.clone().applyMatrix4(at); });
  mesh.updateMatrix();
  return [box.clone().applyMatrix4(mesh.matrix)];
}
/** What is nearest to the middle between two places */
const beside = (from: number, to: number): number => Math.max(from, -to, 0);
const at3 = ([x, z]: [number, number], y: number): [number, number, number] => [x, y, z];

/** Under the stands it is dark, all around */
function doors(arena: Arena, gaps: { x: number; y: number }): Mesh[] {
  const dark = new MeshBasicMaterial({ color: '#3f2717' }), w = arena.width / 2 + gaps.y + DEPTH + 0.4, h = arena.height / 2 + gaps.x + DEPTH + 0.4;
  return ([[0, -h, 0, w], [0, h, Math.PI, w], [-w, 0, Math.PI / 2, h], [w, 0, -Math.PI / 2, h]] as const).map(([x, z, turn, half]) => {
    const mesh = new Mesh(new PlaneGeometry(half * 2, LINTEL + 0.4), dark);
    mesh.position.set(x, LINTEL / 2, z);
    mesh.rotation.y = turn;
    return mesh;
  });
}
