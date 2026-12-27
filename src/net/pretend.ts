/** A net that is only pretended, in one process and with a clock of its own, for tests and measuring. As over a WebSocket everything arrives, and in order: what is lost comes later, and holds up what is behind it. */
import { createRng, random, type Rng } from '../sim';

export interface Line { /** seconds, one way */ delay: number; /** up to so many seconds more */ jitter: number; /** 0 to 1 */ lost: number }

export class PretendedNet {
  now = 0;
  private readonly waiting: { at: number; n: number; arrive(): void }[] = [];
  private n = 0;
  private readonly rng: Rng;
  constructor(seed: number) { this.rng = createRng(seed); }

  /** One direction of a line. Texts, as in real life: nobody shares an object with somebody else. */
  way(line: Line, arrive: (text: string) => void): (message: object) => void {
    let last = 0;
    return (message) => {
      const text = JSON.stringify(message);
      let at = this.now + line.delay + random(this.rng) * line.jitter;
      // Noticed and sent again: what comes after it says that it is missing
      while (random(this.rng) < line.lost) at += line.delay * 2 + 0.02;
      last = Math.max(last, at);
      this.waiting.push({ at: last, n: this.n++, arrive: () => arrive(text) });
    };
  }
  pass(seconds: number): void {
    this.now += seconds;
    const due = this.waiting.filter((w) => w.at <= this.now).sort((a, b) => a.at - b.at || a.n - b.n);
    this.waiting.splice(0, this.waiting.length, ...this.waiting.filter((w) => w.at > this.now));
    for (const w of due) w.arrive();
  }
}
