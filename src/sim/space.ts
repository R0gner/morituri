/** The arena is connected at its edges: every distance is the short way around. Walls and columns stand in it. */
import { hypot } from './math';
import type { Arena, World } from './types';

type Size = { width: number; height: number };
type Body = { x: number; y: number };

/** Back into 0 up to size */
export function wrap(value: number, size: number): number {
  if (value >= 0 && value < size) return value;
  const w = ((value % size) + size) % size;
  return w < size ? w : 0;
}
/** The short way from one place to another in one direction */
const short = (d: number, size: number): number => d - size * Math.round(d / size);

export const wrapDeltaIn = (size: Size, dx: number, dy: number): [number, number] => [short(dx, size.width), short(dy, size.height)];
export const wrapDelta = (world: World, dx: number, dy: number): [number, number] => wrapDeltaIn(world.arena, dx, dy);
/** The short way from angle a to angle b, -PI to PI */
export const turnTo = (a: number, b: number): number => short(b - a, Math.PI * 2);

export function place(arena: Arena, body: Body, x: number, y: number): void {
  body.x = wrap(x, arena.width);
  body.y = wrap(y, arena.height);
}

/** Touching is not standing in it, whatever the last digits say */
const HAIR = 1e-9;
/** Moves a circle out of all walls and columns. More than once, because out of one wall can be into the next. */
export function outOfWalls(arena: Arena, body: Body, radius: number): void {
  for (let i = 0; i < 6; i++) if (!pushedOut(arena, body, radius)) return;
  // Deep in walls that push it from one into the other, for example on both sides of an edge: towards the middle until it is free
  const { x, y } = body, dx = arena.width / 2 - x, dy = arena.height / 2 - y, far = hypot(dx, dy) || 1;
  for (let gone = 0.1; gone < far; gone += 0.1) {
    place(arena, body, x + (dx / far) * gone, y + (dy / far) * gone);
    const at = { x: body.x, y: body.y };
    if (!pushedOut(arena, at, radius)) return;
  }
}
function pushedOut(arena: Arena, body: Body, radius: number): boolean {
  let moved = false;
  for (const { x, y, width, height } of arena.walls) {
    const [dx, dy] = wrapDeltaIn(arena, body.x - x - width / 2, body.y - y - height / 2);
    const ox = Math.abs(dx) - width / 2, oy = Math.abs(dy) - height / 2;
    if (ox >= radius - HAIR || oy >= radius - HAIR) continue;
    if (ox <= 0 || oy <= 0) {                       // beside a side, or in the wall: out the nearest way
      const alongX = ox > oy;
      const nx = alongX ? Math.sign(dx) || 1 : 0, ny = alongX ? 0 : Math.sign(dy) || 1, much = radius - Math.max(ox, oy);
      place(arena, body, body.x + nx * much, body.y + ny * much);
      moved = true;
      continue;
    }
    const far = hypot(ox, oy);                 // at a corner
    if (far >= radius - HAIR) continue;
    place(arena, body, body.x + (Math.sign(dx) * ox * (radius - far)) / far, body.y + (Math.sign(dy) * oy * (radius - far)) / far);
    moved = true;
  }
  for (const c of arena.columns) {
    const [dx, dy] = wrapDeltaIn(arena, body.x - c.x, body.y - c.y), far = hypot(dx, dy), least = c.radius + radius;
    if (far >= least - HAIR) continue;
    place(arena, body, body.x + (far ? dx / far : 1) * (least - far), body.y + (far ? dy / far : 0) * (least - far));
    moved = true;
  }
  return moved;
}

/** When a way first touches a circle: 0 at its beginning, 1 at its end. x, y: from the middle of the circle to the beginning. */
export function meets(x: number, y: number, dx: number, dy: number, radius: number): number | null {
  const c = x * x + y * y - radius * radius;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy, b = x * dx + y * dy;
  if (!a || b >= 0) return null;
  const d = b * b - a * c;
  if (d < 0) return null;
  const t = (-b - Math.sqrt(d)) / a;
  return t <= 1 ? t : null;
}

/** Where a way first touches a wall or a column, and which way that one looks there */
export interface Touch { t: number; nx: number; ny: number }
/** feet: also columns that are broken off, above which everything else passes */
export function firstWall(arena: Arena, x: number, y: number, dx: number, dy: number, radius: number, feet = false): Touch | null {
  let first: Touch | null = null;
  for (const w of arena.walls) {
    const [mx, my] = wrapDeltaIn(arena, x + dx / 2 - w.x - w.width / 2, y + dy / 2 - w.y - w.height / 2);
    const touch = meetsBox(mx - dx / 2, my - dy / 2, dx, dy, w.width / 2 + radius, w.height / 2 + radius);
    if (touch && (!first || touch.t < first.t)) first = touch;
  }
  for (const c of arena.columns) {
    if (c.low && !feet) continue;
    const [mx, my] = wrapDeltaIn(arena, x + dx / 2 - c.x, y + dy / 2 - c.y), bx = mx - dx / 2, by = my - dy / 2, least = c.radius + radius;
    const t = bx * dx + by * dy < 0 ? meets(bx, by, dx, dy, least) : null;
    if (t === null || (first && t >= first.t)) continue;
    const nx = bx + dx * t, ny = by + dy * t, far = hypot(nx, ny) || 1;
    first = { t, nx: nx / far, ny: ny / far };
  }
  return first;
}
function meetsBox(x: number, y: number, dx: number, dy: number, w: number, h: number): Touch | null {
  const inX = dx ? (-Math.sign(dx) * w - x) / dx : Math.abs(x) < w ? -Infinity : Infinity;
  const inY = dy ? (-Math.sign(dy) * h - y) / dy : Math.abs(y) < h ? -Infinity : Infinity;
  const outX = dx ? (Math.sign(dx) * w - x) / dx : Infinity, outY = dy ? (Math.sign(dy) * h - y) / dy : Infinity;
  const t = Math.max(inX, inY);
  if (t < 0 || t > 1 || t >= Math.min(outX, outY)) return null;
  return inX > inY ? { t, nx: -Math.sign(dx), ny: 0 } : { t, nx: 0, ny: -Math.sign(dy) };
}

/** Whether nothing stands between two places, the short way */
export function sees(arena: Arena, a: Body, b: Body): boolean {
  if (!arena.walls.length && !arena.columns.length) return true;
  const [dx, dy] = wrapDeltaIn(arena, b.x - a.x, b.y - a.y);
  return !firstWall(arena, a.x, a.y, dx, dy, 0);
}
