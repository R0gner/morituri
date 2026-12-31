/**
 * Where the dead aim. A ring in four quarters, as large as the ground on which the stone hits somebody, and in the middle the stone, as
 * large as it is. The quarters fill until the next one may be thrown, then the stone in the middle is filled as well and all of it beats.
 * Everything has a dark rim, and a light one around it if the colour is dark, so it stands out on light sand and in the red night of the
 * closing edge.
 */
import { Color, Vector3 } from 'three/webgpu';
import { numbers, restOf, wrapDeltaIn, type Arena, type Frame, type Mark, type Point, type World } from '../sim';
import { rimOf } from './colors';
import { copiesOf } from './pen';
import type { Quads } from './quads';
import { settings } from './settings';

export const DARK = new Color(0.014, 0.008, 0.006);
const PALE = new Color(1.5, 1.3, 1), BRIGHT = new Color();
const STONE = numbers.STONE.radius.stone, REACH = STONE + numbers.RADIUS;
/** Metres. Pieces of a quarter, and half of the gap between two. */
const RIM = 0.065, PIECES = 6, GAP = 0.15;

/** How much of the ring is full, 1: they may throw */
export function filled({ again }: Mark, people: number): number {
  const { four, sooner } = numbers.AGAIN;
  return Math.max(0, Math.min(1, 1 - again / (four - sooner * Math.max(0, people - 4))));
}

/** Keeps the marks of the last step so moving marks blend evenly on screens faster than 60 Hz */
export class Marks {
  private step = -1;
  private prev = new Map<number, Mark>();
  private curr = new Map<number, Mark>();

  begin(): void { this.step = -1; this.prev.clear(); this.curr.clear(); }

  show(frame: Frame, people: readonly { id: string; bot: boolean }[], colors: readonly Color[], quads: { ground: Quads; above: Quads }, time: number): void {
    const { world, blend } = frame;
    if (world.phase !== 'fight') return;
    if (world.step !== this.step) {
      if (this.step >= 0 && world.step > this.step) this.prev = new Map(this.curr);
      else this.prev.clear();
      this.step = world.step;
      this.curr.clear();
      for (const f of world.fighters) if (f.mark && f.state === 'dead') this.curr.set(f.id, { ...f.mark });
    }
    const rest = restOf(frame), { arena } = world;
    const blended = new Map<number, Mark>();
    for (const f of world.fighters) {
      if (!f.mark || f.state !== 'dead') continue;
      const was = this.prev.get(f.id);
      if (!was || blend >= 1) { blended.set(f.id, f.mark); continue; }
      const [dx, dy] = wrapDeltaIn(arena, f.mark.x - was.x, f.mark.y - was.y);
      const smooth = dx * dx + dy * dy <= 4, back = 1 - blend;
      const x = smooth ? ((f.mark.x - dx * back) % arena.width + arena.width) % arena.width : f.mark.x;
      const y = smooth ? ((f.mark.y - dy * back) % arena.height + arena.height) % arena.height : f.mark.y;
      const again = was.again >= f.mark.again ? Math.min(was.again, f.mark.again + rest) : f.mark.again;
      blended.set(f.id, { x, y, again });
    }
    drawMarks(world, people, colors, quads, time, blended);
  }
}

/** Whoever aims at this device has to find theirs at once. What others do, and bots, is only to be seen. */
export function marks(world: World, people: readonly { id: string; bot: boolean }[], colors: readonly Color[], quads: { ground: Quads; above: Quads }, time: number): void {
  drawMarks(world, people, colors, quads, time);
}

function drawMarks(world: World, people: readonly { id: string; bot: boolean }[], colors: readonly Color[], { ground, above }: { ground: Quads; above: Quads }, time: number, blended?: ReadonlyMap<number, Mark>): void {
  if (world.phase !== 'fight') return;
  // The strong ones on top
  for (const own of [false, true]) for (const f of world.fighters) {
    if (!f.mark || f.state !== 'dead') continue;
    const at = blended?.get(f.id) ?? f.mark;
    const person = people.find((p) => p.id === f.person);
    if ((!!person && !person.bot && settings.own(f.person)) === own) mark(onWall(world.arena, at) ? above : ground, world.arena, at, filled(at, world.fighters.length), colors[f.id]!, own, time);
  }
}

/** A wall or a column hides what lies on the sand behind it, and nobody finds a mark again that is gone */
export function onWall(arena: Arena, { x, y }: Point): boolean {
  const near = REACH + 0.3;
  return arena.walls.some((w) => {
    const [dx, dy] = wrapDeltaIn(arena, x - (w.x + w.width / 2), y - (w.y + w.height / 2));
    return Math.abs(dx) < w.width / 2 + near && Math.abs(dy) < w.height / 2 + near;
  }) || arena.columns.some((c) => Math.hypot(...wrapDeltaIn(arena, x - c.x, y - c.y)) < c.radius + near);
}

function mark(ground: Quads, arena: Arena, at: Mark, full: number, person: Color, own: boolean, time: number): void {
  const ready = full >= 1, beat = ready ? 0.5 + 0.5 * Math.sin(time * 7) : 0, alpha = own ? 1 : 0.42, wide = own ? 0.17 : 0.09, rim = own ? RIM : RIM * 0.6;
  const light = rimOf(person), thin = rim * 0.75;
  // Under a dark colour the light one also shines through where the ring is still empty: dark on dark, nobody would see how full it is
  const color = BRIGHT.copy(person).multiplyScalar(1.5), outer = REACH + (own ? 0.07 * beat : 0), inner = outer - wide;
  for (const [dx, dz] of copiesOf(arena, at.x, at.y, 1.3)) {
    const x = at.x - arena.width / 2 + dx, z = at.y - arena.height / 2 + dz;
    for (let quarter = 0; quarter < 4; quarter++) {
      const from = (quarter / 4) * Math.PI * 2 - Math.PI / 2 + GAP, to = from + Math.PI / 2 - GAP * 2, part = Math.min(1, Math.max(0, full * 4 - quarter));
      if (light) arc(ground, x, z, inner - rim - thin, outer + rim + thin, from - rim - thin, to + rim + thin, light, 0.9 * alpha);
      arc(ground, x, z, inner - rim, outer + rim, from - rim, to + rim, DARK, 0.85 * alpha);
      if (part) arc(ground, x, z, inner, outer, from, from + (to - from) * part, color, alpha);
    }
    if (light) arc(ground, x, z, STONE + (ready ? rim : 0), STONE + (ready ? rim : 0) + thin, 0, Math.PI * 2, light, 0.9 * alpha, 16);
    arc(ground, x, z, 0, STONE + (ready ? rim : 0), 0, Math.PI * 2, DARK, (ready ? 0.85 : 0.4) * alpha, 16);
    if (ready) arc(ground, x, z, 0, STONE, 0, Math.PI * 2, color, alpha, 16);
    if (ready && own) arc(ground, x, z, 0, STONE * 0.45, 0, Math.PI * 2, PALE, 0.5 + 0.5 * beat, 10);
  }
}
export function arc(ground: Quads, x: number, z: number, inner: number, outer: number, from: number, to: number, color: Color, alpha: number, pieces = PIECES): void {
  const put = (out: Vector3, far: number, a: number): Vector3 => out.set(x + Math.cos(a) * far, 0.05, z + Math.sin(a) * far);
  for (let i = 0; i < pieces; i++) {
    const a = from + ((to - from) * i) / pieces, b = from + ((to - from) * (i + 1)) / pieces;
    ground.strip(put(A0, inner, a), put(B0, inner, b), put(A1, outer, a), put(B1, outer, b), color, alpha, alpha);
  }
}
const A0 = new Vector3(), B0 = new Vector3(), A1 = new Vector3(), B1 = new Vector3();
