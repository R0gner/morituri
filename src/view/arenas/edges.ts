/** Which parts of the four edges are open: whoever goes through comes in at the other side. */
import type { Arena } from '../../sim';

/** along x: a piece of the upper (low) or lower edge. along y: of the left (low) or right one. */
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
/** Open from one end to the other (walls around the corner may reach in), on both sides: along x the upper and lower edge, along y the left and right one */
export const isOpen = (arena: Arena, along: 'x' | 'y'): boolean => {
  const long = along === 'x' ? arena.width : arena.height;
  return openParts(arena).filter((p) => p.along === along && p.to - p.from > long - 1.3).length === 2;
};
