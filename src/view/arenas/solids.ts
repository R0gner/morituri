/** What stands still: walls, gates and columns out of the arena, and the stands with people around it. */
import { Box3, BoxGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, SphereGeometry, Vector3, InstancedMesh, type Object3D, type PerspectiveCamera } from 'three/webgpu';
import type { Arena, Rect } from '../../sim';
import { inPicture } from '../camera';
import { modelOf, ownShape, shape, type Model } from '../models';
import { dice } from '../noise';
import { still } from '../pen';
import type { Grade } from '../settings';
import { Crowd, row, type Kind, type Seat } from './crowd';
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
const person = (kind: Kind) => modelOf(`arena/spectator${kind[0]!.toUpperCase()}${kind.slice(1)}`, simplePerson, 'cloth');
const light = (n: 0 | 1) => modelOf(`arena/spectatorLight${n + 1}`, simplePerson, 'cloth');
const simplePerson = (): Model => shape([new CylinderGeometry(0.16, 0.24, 0.75, 7).translate(0, 0.4, 0), 'team'], [new SphereGeometry(0.13, 7, 6).translate(0, 0.95, 0), 'skin']);
/** One by one, for the lab */
export const OBJECTS = { wall, gate, portcullis, column, columnBroken: broken, banner, torch, standRow: steps, 
  spectatorYouth: () => person('youth'), spectatorVeiled: () => person('veiled'), spectatorElder: () => person('elder'), spectatorDrinker: () => person('drinker'), spectatorFarmer: () => person('farmer'),
  spectatorWaver: () => person('waver'), spectatorHooded: () => person('hooded'), spectatorFather: () => person('father'), spectatorLight1: () => light(0), spectatorLight2: () => light(1),
} as const;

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

/** Every tier is so deep and so much higher. The first one stands right behind the walls, only where there are any. The second one goes
 *  all around. Beyond an open edge it stands so much farther away that even a wide screen shows nothing but sand there. */
const FARTHER = 3.4;
const DEPTH = 2.4, RISE = 1.35, FRONT = TOP - 0.05, LINTEL = 2;
/** Where the hips of a row are, and how high its feet. BEHIND: whoever stands behind the last row. */
const SEATS = [[0.84, 0], [0.04, 0.45], [-0.76, 0.9]] as const, BEHIND = [-1.12, 1.35] as const;

/** Metres from the opening of a gate to the first block of the stand: its post hides the rest */
const POST = 0.4;
/** Blocks of about this size, evenly from end to end of each piece */
const blocksOf = (pieces: readonly (readonly [number, number])[], size: number): { along: number; each: number }[] => pieces.flatMap(([from, to]) => {
  const n = Math.max(1, (size === 4 ? Math.ceil : Math.round)((to - from) / size)), each = (to - from) / n;
  return Array.from({ length: n }, (_, i) => ({ along: from + (i + 0.5) * each, each }));
});

interface Flag { at: Matrix4; beat: number }
/** Metres beside the picture: as wide as somebody is, and as far as a hit shakes the camera */
const BESIDE = 0.8;

/** Rows of stone around the arena, with people on them who never sit quite still and jump up when somebody falls */
export class Stands {
  readonly group = new Group();
  /** Bars in the openings below the seats. From above nobody sees them, so they are only there for the last kill. */
  readonly bars = new Group();
  /** Where fire burns */
  readonly fires: Vector3[] = [];
  private readonly crowd: Crowd;
  /** Everything else around the field, and whether any of it is seen from above */
  private readonly around: { mesh: Mesh; seen: boolean }[] = [];
  private above = false;
  /** Pictures from above. The first ones show everything, so that no shader has to be made in the middle of the way down. */
  private pictures = 0;
  private flags: { mesh: InstancedMesh; homes: Flag[] }[] = [];
  private time = 0;
  private waited = 0;
  private turns = 0;

  constructor(arena: Arena, { crowd: share, tiers, bodies }: Pick<Grade, 'crowd' | 'tiers' | 'bodies'>, cloth: Color) {
    const { group } = this, roll = dice(77), rows: Matrix4[] = [], blocks: Matrix4[] = [], front: Matrix4[] = [], flags: Matrix4[] = [], bars: Matrix4[] = [], seats: Seat[] = [];
    const w = arena.width / 2, h = arena.height / 2, open = openParts(arena);
    /** People along a row. where: a place in it, so far to the side and further back than usual. */
    const sit = (from: number, to: number, full: number, stands: boolean, which: Seat['row'], turn: number, where: (at: number, back: number) => [number, number, number]): void => {
      for (const { at, back, lean, friend } of row(from, to, full * share, roll)) { const [x, y, z] = where(at, back); seats.push({ x, y, z, turn: turn + lean, stands, row: which, friend }); }
    };
    const gaps = { x: wideOpen(arena, 'x') ? FARTHER : 0, y: wideOpen(arena, 'y') ? FARTHER : 0 };
    /** Four sides, seen from the middle. `along` goes to the right of whoever sits there. */
    for (const [turn, long, edge, gap, next] of [[0, w, h, gaps.x, gaps.y], [Math.PI, w, h, gaps.x, gaps.y], [Math.PI / 2, h, w, gaps.y, gaps.x], [-Math.PI / 2, h, w, gaps.y, gaps.x]] as const) {
      const far = edge + gap, sin = Math.sin(turn), cos = Math.cos(turn), place = (along: number, out: number): [number, number] => [cos * along - sin * (far + out), -sin * along - cos * (far + out)];
      const isOpen = (along: number): boolean => {
        const [x, z] = place(along, -gap), onX = Math.abs(cos) > 0.5;
        return open.some((p) => (p.along === 'x') === onX && p.low === ((onX ? z : x) < 0) && (onX ? x + w : z + h) > p.from && (onX ? x + w : z + h) < p.to);
      };
      /** Pieces of this side without an opening: each begins below the post of the gate beside it */
      const closed = (): [number, number][] => {
        const onX = Math.abs(cos) > 0.5, way = onX ? cos : -sin, pieces: [number, number][] = [];
        let from = -long;
        const holes = open.filter((p) => (p.along === 'x') === onX && p.low === ((onX ? cos : sin) > 0)).map((p) => [(p.from - long) * way, (p.to - long) * way] as const).map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const);
        for (const [a, b] of holes.sort((p, q) => p[0] - q[0])) { pieces.push([from, a - POST]); from = b + POST; }
        return [...pieces, [from, long] as [number, number]].filter(([a, b]) => b - a > 1);
      };
      for (let tier = 0; tier < tiers; tier++) {
        const half = long + (tier ? next : 0) + tier * DEPTH, y = FRONT + tier * RISE, middle = tier * DEPTH + DEPTH / 2;
        for (const { along, each } of tier ? blocksOf([[-half, half]], 4) : blocksOf(closed(), 2)) {
          const [x, z] = place(along, middle), from = tier === 1 ? LINTEL : -0.2;
          blocks.push(put(x, from, z, turn, each, y - from, DEPTH));
          rows.push(put(x, y, z, turn, each / 4, 1, 1));
          for (const [i, [deep, up]] of (tier === tiers - 1 ? [...SEATS, BEHIND] : SEATS).entries()) {
            const stands = up === BEHIND[1];
            sit(along - each / 2 + 0.3, along + each / 2 - 0.25, stands ? 0.45 : 1, stands, tier || i > 1 ? 2 : i ? 1 : 0, turn, (at, back) => at3(place(at, middle - deep + back), y + up));
          }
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
      for (const [deep, up] of SEATS) sit(r.x + 1, r.x + r.width - 0.8, 1, false, up ? 1 : 0, turn, (x, back) => [x - w, TOP - 0.13 + up, mz + Math.cos(turn) * (deep * part - 0.1 - back)]);
    }
    const flat = { shadow: false };
    group.add(...still(block(), blocks, flat), ...still(wall(), front, flat), ...still(steps(), rows, flat), this.bars);
    this.bars.add(...still(portcullis(), bars, flat));
    this.crowd = new Crowd(seats, person, light, bodies);
    if (seats.length) group.add(...this.crowd.meshes);
    const homes = flags.map((at): Flag => ({ at, beat: roll() * 6.28 }));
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
    const crowd = new Set<Object3D>(this.crowd.meshes);
    for (const o of group.children) if (o instanceof Mesh && !crowd.has(o)) this.around.push({ mesh: o, seen: true });
  }

  /** All stand up, and stay up for as long as this is called for every picture */
  rise(): void { this.crowd.rise(); }
  /** Somebody has died at this place, from the middle of the arena. last: that was the end of the round. */
  cheer(x: number, z: number, last: boolean): void { this.crowd.cry(x, z, last ? 1 : 0.72, last ? 2.4 : 1.3); }
  /** So close to the camera people have detailed bodies, in metres */
  detail(bodies: number): void { this.crowd.far = bodies; }
  /** From above only the first rows are in the picture, if any. The others are neither moved nor drawn until the camera comes down. */
  seenFrom(high: number, aspect: number): void {
    this.crowd.seenFrom(high, aspect, BESIDE);
    for (const a of this.around) a.seen = boxesOf(a.mesh).some((box) => inPicture(high, aspect, beside(box.min.x, box.max.x), box.min.y, beside(box.min.z, box.max.z), 0.5));
    this.show(this.above);
  }
  private show(above: boolean): void {
    this.above = above;
    for (const { mesh, seen } of this.around) mesh.visible = seen || !above;
  }
  /** calm: only when something happens, to save time. above: seen from high up, not from down there. camera: only what is in its picture. */
  next(passed: number, calm: boolean, above: boolean, camera: PerspectiveCamera | null = null): void {
    const far = above && ++this.pictures > 2, turned = far !== this.above;
    if (turned) this.show(far);
    // Clothes in the wind and people far away need fewer pictures than fighters: every third one from above, every second one from close by
    this.waited += passed;
    if (++this.turns % (far ? 3 : 2) && !turned) return;
    const seconds = this.waited;
    this.waited = 0;
    this.time += seconds;
    const { time } = this;
    if (turned || !far || !calm || !this.crowd.quiet) this.crowd.next(seconds, above ? null : camera, far);
    this.wind(time);
  }
  private wind(time: number): void {
    for (const { mesh, homes } of this.flags) {
      const { array } = mesh.instanceMatrix;
      homes.forEach(({ at, beat }, n) => {
        // The wind leans it and swings it round a little: its second row of numbers is the way up, the third its face
        const lean = 0.05 * Math.sin(time * 1.7 + beat) + 0.03 * Math.sin(time * 4.3 + beat * 2), e = at.elements;
        for (const k of [0, 2]) { array[n * 16 + 4 + k] = e[4 + k]! + e[8 + k]! * lean; array[n * 16 + k] = e[k]! + e[8 + k]! * lean * 2.2; }
      });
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

/** For the lab: a piece of the stands, with all bodies next to each other in the first row. It gets close, somebody dies, and then the long cheering. */
export class Audience {
  static readonly LASTS = 16;
  readonly object = new Group();
  private readonly crowd: Crowd;
  private readonly mood = { level: 0, cheering: 0 };
  private last = 0;
  constructor() {
    const roll = dice(5), seats: Seat[] = (['youth', 'veiled', 'elder', 'drinker', 'farmer', 'waver', 'hooded', 'father'] as const).map((kind, i) => ({ kind, x: 2.8 - i * 0.8, y: 0, z: -SEATS[0][0], turn: Math.PI, stands: kind === 'father', row: 0 as const, friend: i % 2 ? 0.7 : -0.7 }));
    for (const [deep, up] of [...SEATS.slice(1), BEHIND]) for (const { at, back, lean, friend } of row(-3.8, 3.8, up === BEHIND[1] ? 0.45 : 1, roll)) seats.push({ x: at, y: up, z: -deep + back, turn: Math.PI + lean, stands: up === BEHIND[1], row: 2, friend });
    this.crowd = new Crowd(seats, person, light, Infinity, this.mood);
    this.object.add(...still(steps(), [put(-2, 0, 0, Math.PI), put(2, 0, 0, Math.PI)]), ...this.crowd.meshes);
  }
  readonly at = (time: number): void => {
    const { last, mood, crowd } = this, passes = (at: number): boolean => last < at && time >= at;
    this.last = time;
    mood.level = time > 3.5 && time < 9 ? 0.8 : 0;
    mood.cheering = time > 10 ? Audience.LASTS - 1.5 - time : 0;
    if (passes(6.5)) crowd.cry(4, -6, 0.72, 1.3);
    if (passes(10)) crowd.cry(-4, -6, 1, 2.4);
    crowd.next(Math.max(0, time - last), null, true);
  };
}
