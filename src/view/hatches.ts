/**
 * Weapons come up on a lift. At every place that has one the sand has a hole (ground.ts), and two leaves close it. They tremble, swing
 * down into the shaft, and out of the dark comes a platform on four ropes with the weapon on it, one end raised on a rest. It stops level
 * with the floor. When the weapon is gone and nobody is near, the empty platform goes down and the leaves close.
 *
 * The camera hangs high above, so something that only comes up would hardly change in the picture. That is why the shaft gets narrower the
 * deeper it is (`narrowAt`), and with it everything in it gets smaller: as if one looked into it from close by. The dark in it are thin
 * layers one above the other, so whatever comes up through them gets brighter from its highest end on. The shadow of the edge is the real one.
 */
import { BoxGeometry, Color, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Vector3, type BufferGeometry, type Object3D } from 'three/webgpu';
import { liftFree, numbers, restOf, type Arena, type Frame, type Thing, type WeaponKind, type World } from '../sim';
import { ownShape, shape, type LookName, type Model } from './models';
import type { Pen } from './pen';
import { slotOf } from './things';
import { lifted, matrixOf, type Pose } from './things/pose';

const { LIFT } = numbers;
/** Seconds before (-) and after the weapon can be taken. The last three count from the moment the empty platform goes down. */
export const TIMES = { trembles: -LIFT.before - LIFT.opens - LIFT.up, opens: -LIFT.opens - LIFT.up, rises: -LIFT.up - 0.05, down: 0.5, closes: 0.32, shut: 0.75 } as const;
/** How deep the platform goes, and how wide the shaft still is down there */
export const DEEP = 2;
const NARROW = 0.5;
/** Above the sand: the floor when all is shut. Half of the platform, that fits between the leaves that hang down. */
const FLUSH = 0.02, PLATE = { x: 0.65, y: 0.375 };
/** Where the ropes hang, half as far apart */
const ROPES = { x: 0.6, y: 0.335 };
/** Radians: how far a leaf swings, along the wall that leans inwards */
const SWINGS = 1.36;
/** Layers of dark, and how much each takes away */
const LAYERS = 14, TAKES = 0.15;

const clamp = (k: number): number => Math.min(1, Math.max(0, k));
const soft = (from: number, to: number, t: number): number => { const k = clamp((t - from) / (to - from)); return k * k * (3 - 2 * k); };
export const narrowAt = (deep: number): number => 1 - ((1 - NARROW) * Math.max(0, deep)) / DEEP;

/** deep: metres below the floor, open: 1 the leaves hang down, shakes: 0 to 1, settled: 1 what was too long for the shaft has slid back to the middle */
export interface Stage { deep: number; open: number; shakes: number; settled: number }
/** Before (-) and after it can be taken. waits: the platform is still up from the last time, and only goes to fetch the next one. */
export function stageAt(t: number, waits = false): Stage {
  const { trembles, opens, rises } = TIMES, fetched = waits ? soft(opens, rises, t) : 1;
  // Quick at first, slower at the end, and a jolt when it stops
  const way = clamp((t - rises) / -rises), jolt = t > 0 ? 0.035 * Math.exp(-11 * t) * Math.sin(40 * t) : 0;
  return {
    deep: Math.max(0, DEEP * (t < rises ? fetched : (1 - way) ** 1.45) + jolt),
    // They fall, and swing back a little
    open: t < trembles ? 0 : waits ? 1 : t < opens ? 0 : fallen((t - opens) / LIFT.opens),
    shakes: t < trembles || t > opens ? 0 : 0.3 + 0.7 * soft(trembles, opens, t),
    settled: soft(0, 0.22, t),
  };
}
const fallen = (k: number): number => (k < 0.7 ? (k / 0.7) ** 2 : 1 - (k < 1 ? 0.09 * Math.sin(((k - 0.7) / 0.3) * Math.PI) : 0));
/** The empty platform goes down, so many seconds ago */
export const lowering = (t: number): Stage => ({ deep: DEEP * soft(0, TIMES.down, t), open: 1 - soft(TIMES.closes, TIMES.shut, t), shakes: 0, settled: 1 });
const SHUT: Stage = { deep: DEEP, open: 0, shakes: 0, settled: 0 };

type Bit = readonly [BufferGeometry, LookName, number?];
/** From one corner to the other. y: up. */
const block = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): BufferGeometry => new BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

/** A frame of stone around the hole, level with the sand, with iron at its corners */
function rimShape(): Model {
  // It hangs over the edge a little, so that no sand is seen between it and the wall
  const x = LIFT.x - 0.004, y = LIFT.y - 0.004, wide = 0.134, low = -0.02, out = 0.03, bits: Bit[] = [];
  for (const side of [-1, 1]) {
    const from = side < 0 ? -y - wide : y, edge = side < 0 ? -x - wide : x;
    bits.push([block(-x, x, low, out, from, from + wide), 'stone', 0.75], [block(edge, edge + wide, low, out, -y, y), 'stone', 0.66]);
    for (const end of [-x - wide, x]) bits.push([block(end, end + wide, low, out + 0.006, from, from + wide), 'iron', 0.16]);
  }
  return shape(...bits);
}
/** The leaf on the right. 0,0 is its hinge, so it lies to the left of it. */
function leafShape(): Model {
  const bits: Bit[] = [], long = LIFT.x - 0.006, half = LIFT.y - 0.01, planks = 5, each = (half * 2) / planks, tints = [0.82, 0.66, 0.9, 0.72, 0.8];
  for (const [from, to, iron] of [[-long, -long + 0.072, true], [-long + 0.072, -0.17, false], [-0.17, -0.09, true], [-0.09, 0, false]] as const) {
    if (iron) { bits.push([block(from, to, -0.04, 0.002, -half, half), 'iron', 0.14]); continue; }
    for (let i = 0; i < planks; i++) bits.push([block(from, to, -0.04, 0, -half + i * each + 0.004, -half + (i + 1) * each - 0.004), 'wood', tints[i]]);
  }
  return shape(...bits);
}
/** Walls of stone with a frame of beams every now and then, and the ground in the dark. Closed blocks, so they keep the sun out. */
function shaftShape(): Model {
  const { x, y } = LIFT, thick = 0.12, rows = 6, high = (DEEP + 0.15) / rows, bits: Bit[] = [];
  for (let row = 0; row < rows; row++) {
    const top = -0.001 - row * high, low = top - high, shift = row % 2 ? 0.5 : 0;
    for (const side of [-1, 1]) {
      for (const [half, far, along] of [[x, y, true], [y, x, false]] as const) {
        const n = along ? 4 : 2, each = (half * 2) / n;
        for (let i = 0; i < n + (shift ? 1 : 0); i++) {
          const from = Math.max(-half, -half + (i - shift) * each), to = Math.min(half, -half + (i + 1 - shift) * each), a = side < 0 ? -far - thick : far, tint = 0.62 + ((i * 7 + row * 5 + (side + 1) * 3) % 5) * 0.09;
          bits.push([along ? block(from, to, low, top, a, a + thick) : block(a, a + thick, low, top, from, to), 'stone', tint]);
        }
      }
    }
  }
  for (const deep of [0.62, 1.2, 1.78]) for (const side of [-1, 1]) {
    const z = side < 0 ? -y : y - 0.022, w = side < 0 ? -x : x - 0.022;
    bits.push([block(-x, x, -deep - 0.09, -deep, z, z + 0.022), 'wood', 0.95], [block(w, w + 0.022, -deep - 0.09, -deep, -y, y), 'wood', 0.8]);
  }
  bits.push([block(-x, x, -DEEP - 0.25, -DEEP - 0.12, -y, y), 'leather', 0.3]);
  const model = shape(...bits), at = model.plain!.getAttribute('position');
  for (let i = 0; i < at.count; i++) { const k = narrowAt(-at.getY(i)); at.setXYZ(i, at.getX(i) * k, at.getY(i), at.getZ(i) * k); }
  return model;
}
/** Where the higher end of the weapon lies: metres to the right of the middle, and how high */
const REST = { x: 0.3, high: 0.17 };
/** Pale planks in an iron frame, and the rest */
function plateShape(): Model {
  const { x, y } = PLATE, bits: Bit[] = [], planks = 7, inner = x - 0.05, each = (inner * 2) / planks, tints = [1.5, 1.25, 1.6, 1.35, 1.5, 1.2, 1.45];
  for (let i = 0; i < planks; i++) bits.push([block(-inner + i * each + 0.005, -inner + (i + 1) * each - 0.005, -0.06, 0, -y + 0.05, y - 0.05), 'wood', tints[i]]);
  for (const side of [-1, 1]) {
    const z = side < 0 ? -y : y - 0.05, w = side < 0 ? -x : inner;
    bits.push([block(-x, x, -0.07, 0.008, z, z + 0.05), 'iron', 0.3], [block(w, w + 0.05, -0.07, 0.008, -y + 0.05, y - 0.05), 'iron', 0.3]);
  }
  bits.push([block(REST.x - 0.045, REST.x + 0.045, 0, REST.high, -0.17, 0.17), 'wood', 0.7]);
  return shape(...bits);
}
const rim = () => ownShape('hatchRim', rimShape), leaf = () => ownShape('hatchLeaf', leafShape), shaft = () => ownShape('hatchShaft', shaftShape), plate = () => ownShape('hatchPlate', plateShape);
const rope = () => ownShape('hatchRope', () => shape([block(-0.018, 0.018, -1, 0, -0.018, 0.018), 'cloth', 1.25]));
const grain = () => ownShape('hatchGrain', () => shape([new IcosahedronGeometry(0.62, 0), 'sand', 1.5]));

/** Sand that runs into the gap while they tremble, and from the leaves when they fall: when it comes, along the gap, how far beside it at first, how large */
const GRAINS = Array.from({ length: 22 }, (_, i) => {
  const lot = (n: number): number => { const s = Math.sin(i * 91.7 + n * 47.3) * 43758.5453; return s - Math.floor(s); };
  return { from: i < 13 ? TIMES.trembles + 0.1 + lot(0) * 0.95 : TIMES.opens + lot(0) * 0.12, along: (lot(1) * 2 - 1) * (LIFT.y - 0.05), beside: (lot(2) * 2 - 1) * (i < 13 ? 0.16 : 0.6), size: 0.016 + lot(3) * 0.02 };
});
const RUNS = 0.22, FALLS = 0.34;

interface Hatch { x: number; y: number; time: number; inside: WeaponKind; opened: number; thing: number; up: boolean; left: number; stirred: number; stage: Stage }

export class Hatches {
  private all: Hatch[] = [];
  private arena!: Arena;
  private readonly matrix = new Matrix4();
  private readonly cage = new Matrix4();
  private readonly pose: Pose = { x: 0, y: 0, z: 0, angle: 0, pitch: 0, roll: 0, pivot: 0 };
  /** Nine at once, each also on the other sides of two edges */
  private readonly dark = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#0d0704', transparent: true, opacity: TAKES, depthWrite: false }), LAYERS * 36);

  constructor(scene: Object3D) {
    // Made now, so that nothing has to be when the first one opens
    for (const slot of [rim, leaf, shaft, plate, rope, grain]) slot();
    this.dark.frustumCulled = false;
    this.dark.renderOrder = 0.5;                    // below the marks on the sand
    scene.add(this.dark);
  }

  begin({ arena }: World): void {
    this.arena = arena;
    this.all = arena.boxes.map(({ x, y }) => ({ x, y, time: -9, inside: 'sword', opened: -9, thing: -1, up: false, left: -1, stirred: 0, stage: SHUT }));
  }

  /** `dust` is called where some rises, in the space of the picture */
  next(frame: Frame, dust: (x: number, z: number, count: number, speed: number, size: number) => void): void {
    const { world, events, seconds, slow } = frame, rest = restOf(frame), last = world.step * numbers.STEP, now = last - rest, fights = world.phase === 'fight';
    for (const h of this.all) {
      const box = fights ? world.boxes.find((b) => b.x === h.x && b.y === h.y) : undefined, was = h.time;
      // Online the box is gone a little before the server has said so. It must not close meanwhile.
      if (events.some((e) => e.type === 'box' && e.x === h.x && e.y === h.y) || (fights && !box && was > -0.1 && was < 0)) this.opens(h, world, last);
      h.time = box ? -box.opensIn - rest : -9;
      if (box) h.inside = box.inside;
      this.moves(h, world, was, now, seconds * slow);
      this.dusts(h, was, now, dust);
    }
  }
  /** was: its time in the last picture */
  private moves(h: Hatch, world: World, was: number, now: number, passed: number): void {
    if (h.time >= TIMES.trembles) {
      h.stage = stageAt(h.time, h.up);
      if (h.left >= 0) this.goesDown(h, now);
      return;
    }
    if (h.up) { this.stays(h, world, now); return; }
    h.stage = SHUT;
    if (world.phase === 'fight' || was <= TIMES.trembles || was >= 0) return;
    // The round is over before it is up: back down with it
    h.time = was - passed;
    h.stage = { ...stageAt(h.time), shakes: 0 };
  }
  private opens(h: Hatch, world: World, last: number): void {
    const id = newestAt(world, h.x, h.y);
    if (h.up && id === h.thing && h.left < 0) return;
    Object.assign(h, { opened: last, thing: id, up: true, left: -1 });
  }
  /** Level with the floor, until nothing lies there any more */
  private stays(h: Hatch, world: World, now: number): void {
    h.stage = stageAt(Math.max(0, now - h.opened));
    if (h.left < 0 && now - h.opened > 1 && liftFree(world, h)) h.left = now;
    if (h.left >= 0) this.goesDown(h, now);
  }
  private goesDown(h: Hatch, now: number): void {
    const since = now - h.left;
    if (since < TIMES.shut) { h.stage = { ...lowering(since), shakes: h.stage.shakes }; return; }
    h.left = -1;
    h.up = false;
  }
  /** Out of the gap while it trembles, when the leaves have fallen, and around the platform when it stops. Never above it: one wants to see it. */
  private dusts(h: Hatch, was: number, now: number, dust: (x: number, z: number, count: number, speed: number, size: number) => void): void {
    const x = h.x - this.arena.width / 2, z = h.y - this.arena.height / 2, around = (n: number, speed: number, size: number): void => {
      for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * Math.PI * 2; dust(x + Math.sign(Math.cos(a)) * Math.min(1, Math.abs(Math.cos(a)) * 1.3) * (LIFT.x + 0.3), z + Math.sign(Math.sin(a)) * Math.min(1, Math.abs(Math.sin(a)) * 1.3) * (LIFT.y + 0.3), 1, speed, size); }
    };
    if (was < TIMES.opens && h.time >= TIMES.opens) around(8, 0.5, 0.3);
    if (h.opened >= 0 && h.up && now - h.opened >= 0 && h.stirred < h.opened) { h.stirred = now; around(10, 0.7, 0.32); }
    if (!h.stage.shakes || now - h.stirred < 0.12) return;
    h.stirred = now;
    dust(x, z + Math.sin(now * 37) * LIFT.y, 1, 0.35, 0.16 + 0.12 * h.stage.shakes);
  }

  /** Whatever has come up here lies on the platform as it came, until somebody takes it */
  on(t: Thing): Matrix4 | null {
    if (t.mode !== 'ground' || t.into >= 0) return null;
    const h = this.all.find((o) => o.up && o.thing === t.id && o.x === t.x && o.y === t.y);
    return h ? this.lies(h, t.kind) : null;
  }
  private lies(h: Hatch, kind: WeaponKind): Matrix4 {
    const { deep, settled } = h.stage;
    return this.matrix.multiplyMatrices(this.cageOf(h), matrixOf(kind, lifted(kind, REST, LIFT.x - 0.08, deep / narrowAt(deep), settled, this.pose), SPARE));
  }
  /** Of everything on the platform: how deep it is, and how much smaller */
  private cageOf({ x, y, stage: { deep } }: Hatch): Matrix4 {
    const k = narrowAt(deep);
    return this.cage.makeScale(k, k, k).setPosition(x - this.arena.width / 2, FLUSH - deep, y - this.arena.height / 2);
  }

  draw(pen: Pen): void {
    const { matrix, arena, dark } = this;
    let layers = 0;
    for (const h of this.all) {
      const { x, y, time, up, stage: { deep, open, shakes } } = h, px = x - arena.width / 2, pz = y - arena.height / 2;
      pen.at(arena, x, y);
      pen.draw(rim(), matrix.makeTranslation(px, 0, pz));
      // They rattle: each at its own beat, and never so far that it sticks in the sand
      const rattle = (beat: number): number => shakes * (1 - open) * (0.05 + 0.05 * Math.sin(time * beat)), swing = open * SWINGS;
      pen.draw(leaf(), matrix.makeRotationZ(swing + rattle(61)).setPosition(px + LIFT.x, FLUSH, pz));
      pen.draw(leaf(), matrix.makeRotationZ(swing + rattle(47)).premultiply(ROUND).setPosition(px - LIFT.x, FLUSH, pz));
      if (time > TIMES.trembles && time < 0 && !up) this.sand(px, pz, time, pen);
      if (!open) continue;
      pen.draw(shaft(), matrix.makeTranslation(px, 0, pz));
      pen.draw(plate(), this.cageOf(h));
      if (time >= (up ? TIMES.rises : TIMES.opens) && time < 0) pen.draw(slotOf(h.inside), this.lies(h, h.inside), UNDYED);
      const k = narrowAt(deep);
      if (deep > 0.06) for (const sx of [-1, 1]) for (const sz of [-1, 1]) pen.draw(rope(), hangs(px + sx * ROPES.x, FLUSH - 0.03, pz + sz * ROPES.y, px + sx * ROPES.x * k, FLUSH - deep, pz + sz * ROPES.y * k, matrix));
      for (let i = LAYERS; i > 0; i--) {
        const low = (i / LAYERS) * DEEP, wide = narrowAt(low);
        for (const [dx, dz] of pen.copies) if (layers < dark.instanceMatrix.count) dark.setMatrixAt(layers++, matrix.makeScale(LIFT.x * wide + 0.01, 1, LIFT.y * wide + 0.01).setPosition(px + dx, -low, pz + dz));
      }
    }
    // One that is not seen keeps its shader ready
    if (!layers) dark.setMatrixAt(layers++, matrix.makeScale(0, 0, 0));
    dark.count = layers;
    dark.instanceMatrix.needsUpdate = true;
  }
  private sand(px: number, pz: number, time: number, pen: Pen): void {
    for (const { from, along, beside, size } of GRAINS) {
      const t = time - from;
      if (t < 0 || t > RUNS + FALLS) continue;
      const falls = Math.max(0, t - RUNS), low = falls * falls * 5, k = narrowAt(low), aside = beside * (1 - (Math.abs(beside) > 0.16 ? 0.4 : 0.92) * clamp(t / RUNS) ** 2), s = size * Math.min(1, t * 20) * k;
      pen.draw(grain(), this.matrix.makeRotationY(from * 50 + t * 6).scale(BIG.set(s, s, s)).setPosition(px + aside * k, FLUSH + size / 2 - low, pz + along * k));
    }
  }
}
function newestAt(world: World, x: number, y: number): number {
  let id = -1;
  for (const t of world.things) if (t.mode === 'ground' && t.x === x && t.y === y && t.id > id) id = t.id;
  return id;
}
/** What belongs to nobody: undyed leather */
const UNDYED = new Color(0.1, 0.058, 0.036), SPARE = new Matrix4(), ROUND = new Matrix4().makeRotationY(Math.PI), BIG = new Vector3();
const X = new Vector3(), Y = new Vector3(), Z = new Vector3();
/** One metre of rope, from here to there */
function hangs(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: Matrix4): Matrix4 {
  Y.set(x0 - x1, y0 - y1, z0 - z1);
  Z.crossVectors(X.set(1, 0, 0), Y).normalize();
  X.crossVectors(Y, Z).normalize();
  return out.makeBasis(X, Y, Z).setPosition(x0, y0, z0);
}
