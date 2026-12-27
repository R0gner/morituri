/**
 * What flies leaves a trail. Two in one:
 * - the way it has come, longer, wider and hotter with every edge it has crossed
 * - behind the blade of what turns, a bright arc: that half kills, the dark one does not
 * It remembers places by the time of the rules, so it is as long in slow motion.
 */
import { Color, Vector3 } from 'three/webgpu';
import type { Quads } from '../quads';

const MOST = 72, ARC = 0.105, FINE = 0.16;
const WHITE = new Color(1, 0.97, 0.9), HOT = new Color(1.7, 0.24, 0.02);
export interface Size { width: number; height: number }

/** Places in the space of the picture, not brought back over an edge: whoever crosses one leaves the arena here */
interface Mark { time: number; seen: boolean /* false: only in between, for the arc */; middle: Vector3; tip: Vector3; inner: Vector3 }

const a0 = new Vector3(), b0 = new Vector3(), a1 = new Vector3(), b1 = new Vector3(), side = new Vector3(), color = new Color();
/** Beyond an open edge it fades away: there it is seen on the other side */
const within = (p: Vector3, { width, height }: Size): number => {
  const out = Math.max(Math.abs(p.x) - width / 2, Math.abs(p.z) - height / 2);
  return out <= 0 ? 1 : Math.max(0, 1 - out / 0.6);
};

export class Trail {
  private marks: Mark[] = [];
  private spare: Mark[] = [];

  get empty(): boolean { return !this.marks.length; }
  clear(): void { this.spare.push(...this.marks.splice(0)); }

  /** Another place it has been. `from`: the angle before, for the arc in between. blade: from where to where it is bright, from the pivot. */
  add(time: number, x: number, y: number, z: number, angle: number, from: number, inner: number, tip: number, size: Size): void {
    const last = this.marks[this.marks.length - 1];
    if (last && time <= last.time) return;
    const start = last?.time ?? time, before = last ? a0.copy(last.middle) : a0.set(x, y, z);
    // Over an edge: all that was goes along, to the outside
    const jumpX = Math.round((x - before.x) / size.width) * size.width, jumpZ = Math.round((z - before.z) / size.height) * size.height;
    if (jumpX || jumpZ) {
      for (const m of this.marks) for (const p of [m.middle, m.tip, m.inner]) { p.x += jumpX; p.z += jumpZ; }
      before.x += jumpX;
      before.z += jumpZ;
    }
    const pieces = last ? Math.min(12, Math.max(1, Math.ceil(Math.abs(angle - from) / FINE))) : 1;
    for (let i = 1; i <= pieces; i++) {
      const t = i / pieces, m = this.spare.pop() ?? { time: 0, seen: true, middle: new Vector3(), tip: new Vector3(), inner: new Vector3() };
      const now = from + (angle - from) * t, c = Math.cos(now), s = Math.sin(now);
      m.time = start + (time - start) * t;
      m.seen = i === pieces;
      m.middle.set(before.x + (x - before.x) * t, before.y + (y - before.y) * t, before.z + (z - before.z) * t);
      m.tip.set(m.middle.x + c * tip, m.middle.y, m.middle.z + s * tip);
      m.inner.set(m.middle.x + c * inner, m.middle.y, m.middle.z + s * inner);
      this.marks.push(m);
    }
    while (this.marks.length > MOST) this.spare.push(this.marks.shift()!);
  }

  /** turns: it has a blade that comes round. wide: of its way. copies: for the other side of an edge. */
  draw(quads: Quads, time: number, { owner, crossed, turns, wide, size }: { owner: Color; crossed: number; turns: boolean; wide: number; size: Size }): void {
    const { marks } = this, lasts = 0.17 + crossed * 0.075;
    while (marks.length && time - marks[0]!.time > lasts) this.spare.push(marks.shift()!);
    const hot = Math.min(1, crossed / 4), strong = 0.5 + 0.1 * Math.min(5, crossed), broad = wide * (1 + crossed * 0.28);
    let way: Mark | null = null;
    marks.forEach((q, i) => {
      if (q.seen) {
        color.copy(owner).lerp(WHITE, 0.08).lerp(HOT, hot * 0.8);
        if (way) this.path(quads, way, q, { time, lasts, broad, strong, size });
        way = q;
      }
      if (!turns || !i || time - q.time > ARC) return;
      const p = marks[i - 1]!, young = Math.max(0, 1 - (time - p.time) / ARC), younger = 1 - (time - q.time) / ARC;
      a0.copy(p.inner);
      b0.copy(p.tip);
      a1.copy(q.inner);
      b1.copy(q.tip);
      color.copy(WHITE).lerp(owner, 0.12).lerp(HOT, hot * 0.3);
      this.twice(quads, size, 0.62 * young ** 1.5 * within(p.middle, size), 0.62 * younger ** 1.5 * within(q.middle, size));
    });
  }

  /** A piece of the way it has come, narrow where it is old */
  private path(quads: Quads, p: Mark, q: Mark, { time, lasts, broad, strong, size }: { time: number; lasts: number; broad: number; strong: number; size: Size }): void {
    const from = 1 - (time - p.time) / lasts, to = 1 - (time - q.time) / lasts;
    side.set(p.middle.z - q.middle.z, 0, q.middle.x - p.middle.x);
    const far = side.length();
    if (far < 1e-5) return;
    side.multiplyScalar(broad / 2 / far);
    a0.copy(p.middle).addScaledVector(side, from);
    b0.copy(p.middle).addScaledVector(side, -from);
    a1.copy(q.middle).addScaledVector(side, to);
    b1.copy(q.middle).addScaledVector(side, -to);
    for (const v of [a0, b0, a1, b1]) v.y -= 0.06;
    this.twice(quads, size, strong * from * from * within(p.middle, size), strong * to * to * within(q.middle, size));
  }

  /** Here, and once more wherever it reaches over an edge */
  private twice(quads: Quads, { width, height }: Size, from: number, to: number): void {
    quads.strip(a0, b0, a1, b1, color, from, to);
    const reach = 1.8, dx = a1.x > width / 2 - reach ? -width : a1.x < reach - width / 2 ? width : 0, dz = a1.z > height / 2 - reach ? -height : a1.z < reach - height / 2 ? height : 0;
    if (dx) quads.strip(a0, b0, a1, b1, color, from, to, dx, 0);
    if (dz) quads.strip(a0, b0, a1, b1, color, from, to, 0, dz);
  }
}
