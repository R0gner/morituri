/** Chance for things that are made once: the same picture every time. */
export function dice(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Soft noise from 0 to 1 that fits to itself: u and v from 0 to 1 are the whole, with so many waves in it */
export function noise(seed: number, waves: number, high = waves): (u: number, v: number) => number {
  const roll = dice(seed), grid = Float32Array.from({ length: waves * high }, roll);
  return (u, v) => {
    const x = u * waves, y = v * high, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), i0 = ((i % waves) + waves) % waves, i1 = (i0 + 1) % waves;
    const j0 = (((j % high) + high) % high) * waves, j1 = ((j0 / waves + 1) % high) * waves;
    const a = grid[j0 + i0]!, b = grid[j0 + i1]!, c = grid[j1 + i0]!, d = grid[j1 + i1]!;
    return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
  };
}
