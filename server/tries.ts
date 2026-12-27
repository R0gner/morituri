/** Codes that were not there, by whoever has tried them. */
const MOST = 30, WITHIN = 10 * 60_000;

export class Tries {
  private readonly of = new Map<unknown, Map<string, number>>();
  /** So many different ones were wrong lately that not even a right one is looked at. The same one again and again is one. */
  tooMany(who: unknown, now: number): boolean { return this.recent(who, now) >= MOST; }
  add(who: unknown, code: string, now: number): void {
    const codes = this.of.get(who) ?? new Map<string, number>();
    codes.set(code, now);
    this.of.set(who, codes);
  }
  forget(who: unknown): void { this.of.delete(who); }
  /** Now and then */
  tidy(now: number): void { for (const who of [...this.of.keys()]) this.recent(who, now); }
  get size(): number { return this.of.size; }
  private recent(who: unknown, now: number): number {
    const codes = this.of.get(who);
    if (!codes) return 0;
    for (const [code, at] of codes) if (now - at >= WITHIN) codes.delete(code);
    if (!codes.size) this.of.delete(who);
    return codes.size;
  }
}
