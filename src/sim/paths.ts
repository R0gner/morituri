/** The way on foot around walls and columns, for bots. Corners one can walk around are worked out once for each arena. */
import { hypot } from './math';
import { RADIUS } from './numbers';
import { firstWall, outOfWalls, wrapDeltaIn } from './space';
import type { Arena, Point } from './types';

const BESIDE = RADIUS + 0.2;
interface Net { corners: Point[]; far: number[][] }
/** Not part of the world: the same arena always gives the same net */
const nets = new WeakMap<Arena, Net>();

const way = (arena: Arena, a: Point, b: Point): [number, number] => wrapDeltaIn(arena, b.x - a.x, b.y - a.y);
/** Whether one can walk straight there, the short way */
export function walkable(arena: Arena, a: Point, b: Point): boolean {
  const [dx, dy] = way(arena, a, b);
  return !firstWall(arena, a.x, a.y, dx, dy, RADIUS - 0.05, true);
}

function netOf(arena: Arena): Net {
  const known = nets.get(arena);
  if (known) return known;
  const all: Point[] = [];
  for (const w of arena.walls) for (const x of [w.x - BESIDE, w.x + w.width + BESIDE]) for (const y of [w.y - BESIDE, w.y + w.height + BESIDE]) all.push({ x, y });
  for (const c of arena.columns) for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) all.push({ x: c.x + x * (c.radius + BESIDE) * 0.8, y: c.y + y * (c.radius + BESIDE) * 0.8 });
  const corners = all.filter((p) => {
    const at = { ...p };
    p.x = at.x = (p.x + arena.width) % arena.width;
    p.y = at.y = (p.y + arena.height) % arena.height;
    outOfWalls(arena, at, RADIUS);
    return at.x === p.x && at.y === p.y;
  });
  const far = corners.map((a) => corners.map((b) => (walkable(arena, a, b) ? hypot(...way(arena, a, b)) : Infinity)));
  corners.forEach((_, k) => far.forEach((line) => line.forEach((d, j) => { line[j] = Math.min(d, line[k]! + far[k]![j]!); })));
  const net = { corners, far };
  nets.set(arena, net);
  return net;
}

/** Metres by which another way has to be shorter for somebody who already walks to a corner */
const KEPT = 1.5;
/** Where to walk first to get there: the place itself, or a corner before it. kept: the corner they walk to already, or two ways of the same length would take turns */
export function firstOnTheWay(arena: Arena, from: Point, to: Point, kept: Point | null = null): Point {
  if (walkable(arena, from, to)) return to;
  const { corners, far } = netOf(arena), last = corners.map((c) => (walkable(arena, c, to) ? hypot(...way(arena, c, to)) : Infinity));
  let best = to, least = Infinity;
  corners.forEach((c, i) => {
    const near = hypot(...way(arena, from, c)), theirs = !!kept && c.x === kept.x && c.y === kept.y, less = theirs && near > 0.4 ? KEPT : 0;
    if (near < (theirs ? 0.1 : 0.3) || near - less >= least) return;
    const all = near - less + Math.min(...last.map((d, j) => d + far[i]![j]!));
    if (all >= least || !walkable(arena, from, c)) return;
    least = all;
    best = c;
  });
  return best;
}
