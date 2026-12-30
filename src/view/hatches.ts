/**
 * Where boxes come from: a hatch lies flat in the sand at every place that has one, and everybody walks over it. Before it opens it
 * trembles, a box comes up through it, its two doors slide apart, the weapon comes out and lies on them, and all of it goes down again.
 * When it opens is up to the rules. From that moment on the weapon can be taken, so everything after it is only for the eye.
 */
import { BoxGeometry, Color, CylinderGeometry, Matrix4, type BufferGeometry, type Object3D } from 'three/webgpu';
import { numbers, restOf, wrapDeltaIn, type Arena, type Frame, type Thing, type World } from '../sim';
import { modelOf, ownShape, shape, type LookName, type Model } from './models';
import type { Pen } from './pen';
import { slotOf } from './things';
import { lying, matrixOf, type Pose } from './things/pose';
import { Rims } from './things/rim';

/** Seconds before (-) and after it opens */
export const TIMES = { trembles: -1, rises: -0.5, up: -0.1, apart: 0.16, closes: 0.42, sinks: 0.56, down: 0.95 } as const;
/** Of the opening, half of it, and how high the box comes out. The crate is 0.6 high. */
const HALF = { x: 0.7, y: 0.4 }, HIGH = 0.52, CRATE = 0.6;
/** Flush with the sand: marks and weapons still lie above it */
const FLUSH = 0.012, SLIDE = 0.44;

const soft = (from: number, to: number, t: number): number => { const k = Math.min(1, Math.max(0, (t - from) / (to - from))); return k * k * (3 - 2 * k); };

export interface Stage { up: number; apart: number; shakes: number; out: number }
/** up: metres above the sand, apart: 1 the doors are open, shakes: 0 to 1, out: 1 the weapon has come out */
export function stageAt(t: number): Stage {
  const { trembles, rises, up, apart, closes, sinks, down } = TIMES;
  return {
    up: HIGH * (soft(rises, up, t) - soft(sinks, down, t)),
    apart: soft(0, apart, t) - soft(closes, sinks, t),
    shakes: t < trembles || t > 0 ? 0 : 0.35 + 0.65 * soft(trembles, rises, t),
    out: soft(0, apart * 1.3, t),
  };
}

const slab = (w: number, h: number, d: number, x: number, top: number, z: number): BufferGeometry => new BoxGeometry(w, h, d).translate(x, top - h / 2, z);
type Bit = readonly [BufferGeometry, LookName, number?];
const rivet = (x: number, z: number, top: number): Bit => [new CylinderGeometry(0.026, 0.03, 0.02, 7).translate(x, top - 0.006, z), 'bronze', 0.8];

/** Beams around the opening, with iron on the corners */
function rimShape(): Model {
  const wide = 0.13, x = HALF.x + 0.03 + wide / 2, z = HALF.y + 0.03 + wide / 2, bits: Bit[] = [];
  for (const side of [-1, 1]) {
    bits.push([slab((x + wide / 2) * 2, 0.1, wide, 0, 0.016, side * z), 'stone', 0.72], [slab(wide, 0.1, z * 2 - wide, side * x, 0.016, 0), 'stone', 0.66]);
    for (const other of [-1, 1]) bits.push([slab(0.26, 0.1, 0.2, side * (x - 0.05), 0.019, other * (z - 0.02)), 'iron', 0.13], rivet(side * x, other * z, 0.024));
  }
  // The gap around the doors is dark
  bits.push([slab(HALF.x * 2 + 0.08, 0.02, HALF.y * 2 + 0.08, 0, 0.004, 0), 'wood', 0.12]);
  return shape(...bits);
}
/** The door on the right side. The other one is the same, turned around. */
function doorShape(): Model {
  const bits: Bit[] = [[slab(HALF.x - 0.012, 0.03, HALF.y * 2, HALF.x / 2 + 0.006, -0.008, 0), 'wood', 0.25]], planks = 5, each = (HALF.y * 2) / planks;
  for (let i = 0; i < planks; i++) bits.push([slab(HALF.x - 0.014, 0.03, each - 0.018, HALF.x / 2 + 0.006, 0, (i + 0.5) * each - HALF.y), 'wood', [0.82, 0.66, 0.9, 0.72, 0.8][i]]);
  for (const x of [0.055, HALF.x - 0.13]) {
    bits.push([slab(0.075, 0.03, HALF.y * 2, x, 0.004, 0), 'iron', 0.14]);
    for (const z of [-0.3, 0, 0.3]) bits.push(rivet(x, z, 0.008));
  }
  return shape(...bits);
}
const rim = () => ownShape('hatchRim', rimShape), door = () => ownShape('hatchDoor', doorShape);
export const crate = () => modelOf('arena/crate', () => shape([new BoxGeometry(1.4, CRATE, 0.8).translate(0, CRATE / 2, 0), 'wood']));

interface Hatch { x: number; y: number; opened: number; stirred: number; time: number; stage: Stage }
const SHUT = stageAt(-9), UNDYED = new Color(0.1, 0.058, 0.036), RIM = new Color(2.6, 2.1, 1.25);

export class Hatches {
  private all: Hatch[] = [];
  private arena!: Arena;
  private readonly matrix = new Matrix4();
  private readonly spin = new Matrix4().makeRotationY(Math.PI);
  private readonly pose: Pose = { x: 0, y: 0, z: 0, angle: 0, pitch: 0, roll: 0, pivot: 0 };

  private readonly rims: Rims;
  constructor(scene: Object3D) { this.rims = new Rims(scene); }

  begin({ arena }: World): void {
    this.arena = arena;
    this.all = arena.boxes.map(({ x, y }) => ({ x, y, opened: -9, stirred: 0, time: -9, stage: SHUT }));
  }

  /** Before anybody asks for a height. `dust` is called where some rises, in the space of the picture. */
  next(frame: Frame, dust: (x: number, z: number, count: number, speed: number, size: number) => void): void {
    const { world, events } = frame, { STEP } = numbers, rest = restOf(frame), now = world.step * STEP - rest, { width, height } = this.arena;
    for (const e of events) if (e.type === 'box') for (const h of this.all) if (h.x === e.x && h.y === e.y) h.opened = now;
    for (const h of this.all) {
      const opensIn = Math.min(9, ...world.boxes.filter((b) => b.x === h.x && b.y === h.y).map((b) => b.opensIn + rest)), since = now - h.opened;
      h.time = since < TIMES.down ? since : -opensIn;
      h.stage = stageAt(h.time);
      if (!h.stage.shakes || now - h.stirred < 0.07) continue;
      h.stirred = now;
      // Out of the gap, once around it
      const a = (now * 37) % 6.3;
      dust(h.x - width / 2 + Math.cos(a) * (HALF.x + 0.1), h.y - height / 2 + Math.sin(a) * (HALF.y + 0.1), 2 + Math.round(3 * h.stage.shakes), 1.1, 0.55);
    }
  }

  /** So high somebody stands here: on top of a box that is up, and beside it they come up to it as if over a step */
  heightAt(x: number, y: number): number {
    let high = 0;
    for (const h of this.all) {
      if (h.stage.up <= 0) continue;
      const [dx, dy] = wrapDeltaIn(this.arena, x - h.x, y - h.y), away = Math.hypot(Math.max(0, Math.abs(dx) - HALF.x), Math.max(0, Math.abs(dy) - HALF.y));
      high = Math.max(high, h.stage.up * (1 - soft(0.12, 0.5, away)));
    }
    return high;
  }

  /** Whatever lies on a box that is up is drawn here, the things only know the sand. They get the others, and what is in a body, which goes up with it. */
  others(frame: Frame): Frame {
    if (!this.all.some((h) => this.busy(h))) return frame;
    return { ...frame, world: { ...frame.world, things: frame.world.things.filter((t) => !this.under(t)) } };
  }
  private busy = ({ stage, time }: Hatch): boolean => stage.up > 0 || (time >= 0 && time < TIMES.down);
  private under(t: Thing): Hatch | undefined {
    if (t.mode !== 'ground' || t.falls || t.into >= 0) return undefined;
    return this.all.find((h) => this.busy(h) && Math.abs(t.x - h.x) < HALF.x + 0.15 && Math.abs(t.y - h.y) < HALF.y + 0.15);
  }

  draw({ world }: Frame, pen: Pen): void {
    const { matrix, arena } = this;
    for (const { x, y, time, stage: { up, apart, shakes } } of this.all) {
      const px = x - arena.width / 2, pz = y - arena.height / 2, jolt = shakes * Math.sin(time * 71), hop = shakes * 0.035 * Math.abs(Math.sin(time * 43));
      pen.at(arena, x, y);
      pen.draw(rim(), matrix.makeTranslation(px, 0, pz));
      if (up > 0) pen.draw(crate(), matrix.makeRotationY(jolt * 0.012).setPosition(px, up - CRATE, pz));
      const top = FLUSH + up + hop + apart * 0.02;
      pen.draw(door(), matrix.makeRotationY(jolt * 0.03).setPosition(px + apart * SLIDE, top, pz));
      pen.draw(door(), matrix.makeRotationY(-jolt * 0.03).multiply(this.spin).setPosition(px - apart * SLIDE, top, pz));
    }
    this.rims.begin();
    for (const t of world.things) {
      const h = this.under(t);
      if (h) this.lies(t, h, pen);
    }
    this.rims.end();
  }
  private lies(t: Thing, h: Hatch, pen: Pen): void {
    const { matrix, arena } = this, p = lying(t.kind, t.id, this.pose), { up, out } = h.stage;
    // What has just come out grows out of the opening, everything else lay on the doors
    const fresh = t.x === h.x && t.y === h.y && h.time >= 0 ? out : 1;
    Object.assign(p, { x: t.x - arena.width / 2, z: t.y - arena.height / 2, angle: t.angle, y: p.y + up - (1 - fresh) * 0.25 + Math.sin(fresh * Math.PI) * 0.12 });
    pen.at(arena, t.x, t.y);
    pen.draw(slotOf(t.kind), matrixOf(t.kind, p, matrix).multiply(SIZE.makeScale(...three(0.4 + 0.6 * fresh))), UNDYED);
    // It can be taken already
    this.rims.draw(t.kind, matrix, RIM, pen.copies);
  }
}
const SIZE = new Matrix4(), three = (n: number): [number, number, number] => [n, n, n];
