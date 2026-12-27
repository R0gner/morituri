/** A value that goes smoothly through given values at given times. Numbers, places or rotations. */
export type Ease = 'rest' | 'pass' | 'calm';                 // comes to rest there | flows through | flows through, but never beyond a key

export class Track {
  private readonly slopes: number[][] = [];
  private readonly values: number[][] = [];
  constructor(private readonly times: readonly number[], values: readonly (readonly number[])[], private readonly eases: readonly Ease[], private readonly turns = false) {
    for (const v of values) {
      const last = this.values[this.values.length - 1], flip = turns && last && v.reduce((sum, x, i) => sum + x * last[i]!, 0) < 0;
      this.values.push(flip ? v.map((x) => -x) : [...v]);
    }
    times.forEach((_, i) => this.slopes.push(this.slope(i)));
  }
  private slope(i: number): number[] {
    const { times: T, values: V } = this;
    if (i === 0 || i === T.length - 1 || this.eases[i] === 'rest') return V[i]!.map(() => 0);
    const before = T[i]! - T[i - 1]!, after = T[i + 1]! - T[i]!;
    return V[i]!.map((v, k) => {
      const a = (v - V[i - 1]![k]!) / before, b = (V[i + 1]![k]! - v) / after;
      if (this.eases[i] === 'pass') return (a * after + b * before) / (before + after);
      return a * b <= 0 ? 0 : (3 * (before + after)) / ((2 * after + before) / a + (after + 2 * before) / b);
    });
  }
  /** Not only for one time after the other, any order */
  at(t: number): number[] {
    const { times: T, values: V, slopes: S } = this, last = T.length - 1;
    if (t <= T[0]!) return V[0]!;
    if (t >= T[last]!) return V[last]!;
    let i = 0;
    while (t >= T[i + 1]!) i++;
    const h = T[i + 1]! - T[i]!, x = (t - T[i]!) / h, x2 = x * x, x3 = x2 * x;
    const a = 2 * x3 - 3 * x2 + 1, b = (x3 - 2 * x2 + x) * h, c = -2 * x3 + 3 * x2, d = (x3 - x2) * h;
    const out = V[i]!.map((v, k) => v * a + S[i]![k]! * b + V[i + 1]![k]! * c + S[i + 1]![k]! * d);
    if (!this.turns) return out;
    const long = Math.hypot(...out);
    return out.map((v) => v / long);
  }
}
