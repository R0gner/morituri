/**
 * Where boxes come from: a hatch lies flat in the sand at every place that has one, and everybody walks over it. About a second before it
 * opens its doors tremble, then slide apart at ground level so a solid crate rises through the opening with the weapon lying on top, lowers
 * it back onto the sand, and the doors slide shut. Every part sits in its own non-overlapping footprint above the sand so nothing flickers.
 * When it opens is up to the rules. From that moment on the weapon can be taken, so everything after it is only for the eye.
 */
import { BoxGeometry, Color, Matrix4, type BufferGeometry, type Object3D } from 'three/webgpu';
import { numbers, restOf, wrapDeltaIn, type Arena, type Frame, type Thing, type World } from '../sim';
import { modelOf, ownShape, shape, type LookName, type Model } from './models';
import type { Pen } from './pen';
import { slotOf } from './things';
import { lying, matrixOf, type Pose } from './things/pose';
import { Rims } from './things/rim';

/** Seconds before (-) and after it opens */
export const TIMES = { trembles: -1, opens: -0.6, apart: -0.42, rises: -0.48, up: -0.08, out: 0.18, sinks: 0.48, lowered: 0.82, closes: 0.8, down: 1 } as const;
/** Half-size of the opening, how high the crate rises, and full height of crate.glb (0.620 wood + 0.016 iron rim) */
const HALF = { x: 0.72, y: 0.42 }, HIGH = 0.46, CRATE = 0.636;
/** Doors sit cleanly above the sand (20 mm) with no overlapping layers, and slide clear of the rising crate */
const FLUSH = 0.02, SLIDE = 0.74;

const soft = (from: number, to: number, t: number): number => { const k = Math.min(1, Math.max(0, (t - from) / (to - from))); return k * k * (3 - 2 * k); };

export interface Stage { up: number; apart: number; shakes: number; out: number }
/** up: metres above the sand, apart: 1 the doors are open, shakes: 0 to 1, out: 1 the weapon has come out */
export function stageAt(t: number): Stage {
  const { trembles, opens, apart, rises, up, out, sinks, lowered, closes, down } = TIMES;
  return {
    up: HIGH * (soft(rises, up, t) - soft(sinks, lowered, t)),
    apart: soft(opens, apart, t) - soft(closes, down, t),
    shakes: t < trembles || t > apart ? 0 : (0.35 + 0.65 * soft(trembles, opens, t)) * (1 - soft(opens, apart, t)),
    out: soft(0, out, t),
  };
}

const slab = (w: number, h: number, d: number, x: number, top: number, z: number): BufferGeometry => new BoxGeometry(w, h, d).translate(x, top - h / 2, z);
type Bit = readonly [BufferGeometry, LookName, number?];

/** North and south stone guide rails with disjoint iron corner blocks: no overlapping surfaces and well above the sand */
function rimShape(): Model {
  const rail = 0.15, corner = 0.16, z = HALF.y + rail / 2, inner = HALF.x - 0.04, bits: Bit[] = [];
  for (const side of [-1, 1]) {
    bits.push([slab(inner * 2, 0.072, rail, 0, 0.032, side * z), 'stone', 0.72]);
    for (const end of [-1, 1]) bits.push([slab(corner, 0.078, rail, end * (inner + corner / 2), 0.038, side * z), 'iron', 0.16]);
  }
  return shape(...bits);
}
/** The door on the right side, built from strictly disjoint bands along x and z so nothing ever z-fights. The left door is turned around. */
function doorShape(): Model {
  const bits: Bit[] = [], planks = 5, span = (HALF.y - 0.008) * 2, each = span / planks, tints = [0.82, 0.66, 0.9, 0.72, 0.8];
  const bands: readonly [number, number, LookName, boolean][] = [
    [0.004, 0.076, 'iron', false],
    [0.076, 0.544, 'wood', true],
    [0.544, 0.624, 'iron', false],
    [0.624, HALF.x - 0.004, 'wood', true],
  ];
  for (const [x0, x1, look, split] of bands) {
    const w = x1 - x0, cx = (x0 + x1) / 2;
    if (!split) { bits.push([slab(w, 0.046, span, cx, 0.006, 0), look, 0.14]); continue; }
    for (let i = 0; i < planks; i++) bits.push([slab(w, 0.04, each - 0.008, cx, 0, (i + 0.5) * each - span / 2), look, tints[i]]);
  }
  return shape(...bits);
}
/** Solid wooden deck fitting strictly inside the hollow top of crate.glb so weapons rest directly on top of the box */
function deckShape(): Model {
  const bits: Bit[] = [], planks = 4, span = 0.64, each = span / planks, tints = [0.76, 0.64, 0.84, 0.7];
  for (let i = 0; i < planks; i++) bits.push([slab(1.24, 0.06, each - 0.008, 0, 0, (i + 0.5) * each - span / 2), 'wood', tints[i]]);
  return shape(...bits);
}
const rim = () => ownShape('hatchRim', rimShape), door = () => ownShape('hatchDoor', doorShape), deck = () => ownShape('hatchDeck', deckShape);
export const crate = () => modelOf('arena/crate', () => shape([new BoxGeometry(1.4, CRATE, 0.8).translate(0, CRATE / 2, 0), 'wood']));

interface Hatch { x: number; y: number; opened: number; thing: number; stirred: number; time: number; stage: Stage }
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
    this.all = arena.boxes.map(({ x, y }) => ({ x, y, opened: -9, thing: -1, stirred: 0, time: -9, stage: SHUT }));
  }

  /** Before anybody asks for a height. `dust` is called where some rises, in the space of the picture. */
  next(frame: Frame, dust: (x: number, z: number, count: number, speed: number, size: number) => void): void {
    const { world, events } = frame, { STEP } = numbers, rest = restOf(frame), now = world.step * STEP - rest, { width, height } = this.arena;
    for (const e of events) if (e.type === 'box') for (const h of this.all) if (h.x === e.x && h.y === e.y) {
      h.opened = now;
      h.thing = newestAt(world, e.kind, h.x, h.y);
    }
    const fighting = world.phase === 'fight';
    for (const h of this.all) {
      const opensIn = fighting ? Math.min(9, ...world.boxes.filter((b) => b.x === h.x && b.y === h.y).map((b) => b.opensIn + rest)) : 9;
      const since = now - h.opened, opening = since >= 0 && since < TIMES.down;
      h.time = opening ? since : -opensIn;
      if (!opening) h.thing = -1;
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
    if (!this.all.some((h) => h.stage.up > 0)) return frame;
    return { ...frame, world: { ...frame.world, things: frame.world.things.filter((t) => !this.under(t)) } };
  }
  private under(t: Thing): Hatch | undefined {
    if (t.mode !== 'ground' || t.falls || t.into >= 0) return undefined;
    return this.all.find((h) => h.stage.up > 0 && Math.abs(t.x - h.x) < HALF.x + 0.15 && Math.abs(t.y - h.y) < HALF.y + 0.15);
  }

  draw({ world }: Frame, pen: Pen): void {
    const { matrix, arena } = this;
    for (const { x, y, time, stage: { up, apart, shakes } } of this.all) {
      const px = x - arena.width / 2, pz = y - arena.height / 2, jolt = shakes * Math.sin(time * 71), hop = shakes * 0.018 * Math.abs(Math.sin(time * 43));
      pen.at(arena, x, y);
      pen.draw(rim(), matrix.makeTranslation(px, 0, pz));
      if (up > 0.01) {
        pen.draw(crate(), matrix.makeTranslation(px, up - CRATE, pz));
        pen.draw(deck(), matrix.makeTranslation(px, up, pz));
      }
      const top = FLUSH + hop;
      pen.draw(door(), matrix.makeRotationY(jolt * 0.025).setPosition(px + apart * SLIDE, top, pz));
      pen.draw(door(), matrix.makeRotationY(-jolt * 0.025).multiply(this.spin).setPosition(px - apart * SLIDE, top, pz));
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
    // Only the newly spawned thing of this opening emerges; anything else keeps full size on the box
    const fresh = t.id === h.thing && h.time >= 0 ? out : 1;
    Object.assign(p, { x: t.x - arena.width / 2, z: t.y - arena.height / 2, angle: t.angle, y: p.y + up - (1 - fresh) * 0.08 });
    pen.at(arena, t.x, t.y);
    pen.draw(slotOf(t.kind), matrixOf(t.kind, p, matrix).multiply(SIZE.makeScale(...three(0.7 + 0.3 * fresh))), UNDYED);
    // It can be taken already
    this.rims.draw(t.kind, matrix, RIM, pen.copies);
  }
}
function newestAt(world: World, kind: Thing['kind'], x: number, y: number): number {
  let id = -1;
  for (const t of world.things) if (t.mode === 'ground' && t.kind === kind && t.x === x && t.y === y && t.id > id) id = t.id;
  return id;
}
const SIZE = new Matrix4(), three = (n: number): [number, number, number] => [n, n, n];
