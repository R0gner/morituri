/** Not a test: what a player notices of the line, with the real rules and bots that see what a person there would see. lag.test.ts holds the limits and prints everything with MEASURE=1. */
import { quantile, type LineShape } from 'couchgames-sdk/net';
import { buttonsOf } from '../../../src/net/stage';
import { evening } from './evening';

/** The way over the server, as people have it. The same as in docs/netcode.md of Couchgames. */
export const LINES = {
  steady: { ping: 22 },
  usual: { ping: 22, jitter: 12, stall: 120, every: 3000 },
  bad: { ping: 30, jitter: 25, stall: 250, every: 2000 },
} satisfies Record<string, LineShape>;

export interface Lag {
  /** Milliseconds from the pressed button until somebody else sees the blow, half of them and 95 % */
  blow: number; blow95: number;
  /** The same until they see it themselves */
  own: number;
  /** Ticks guessed ahead on average */
  ahead: number;
  /** Guesses made anew because one was wrong, in a second, and how far somebody then was from where they had been, in metres */
  again: number; far99: number;
  /** More than 30 cm, in a minute */
  jumps: number;
  /** Per cent of the time in which the picture waits for the line */
  waits: number;
  /** Per cent of the inputs that came too late */
  late: number;
}

export function lag(line: LineShape, { runs = 8, from = 0, seconds = 60, ...options }: { runs?: number; from?: number; seconds?: number } & Parameters<typeof evening>[1] = {}): Lag {
  const blows: number[] = [], own: number[] = [], far: number[] = [];
  let ahead = 0, waited = 0, late = 0, pictures = 0;
  for (let seed = from + 1; seed <= from + runs; seed++) {
    // Everybody has hiccups of their own
    const e = evening([line, line, line], { seed, sum: false, ...options });
    // In the same network one of them computes after some seconds in the menu
    e.pass(options.near ? 6 : 1);
    e.go();
    e.pass(3);
    for (const { client: { counts } } of e.players) { Object.assign(counts, { depth: 0, waited: 0, late: 0 }); counts.far.length = 0; }
    /** When this device has seen each strike for the first time, and when the button for it was pressed */
    const pressed = e.players.map(() => -Infinity), held = e.players.map(() => false), saw = e.players.map(() => new Map<string, number>()), begun = new Map<string, number>();
    e.pass(seconds, () => {
      const now = e.now() * 1000;
      e.players.forEach((p, i) => {
        const on = !!(buttonsOf(p.pressed[0] ?? 0) & 3), shown = p.client.shown();
        if (on && !held[i]) pressed[i] = now;
        held[i] = on;
        for (const f of shown?.world.fighters ?? []) {
          if (f.state !== 'strike') continue;
          const strike = `${shown!.stage.round} ${f.person} ${shown!.world.step - Math.round(f.time * 60)}`;
          if (saw[i]!.has(strike)) continue;
          saw[i]!.set(strike, now);
          // What was pressed long before had to wait for the rules, not for the line
          if (f.person === p.people[0] && now - pressed[i]! < 200) { begun.set(strike, pressed[i]!); own.push(now - pressed[i]!); }
        }
      });
    });
    for (const [strike, at] of begun) for (const [i, p] of e.players.entries()) { const seen = saw[i]!.get(strike); if (seen !== undefined && !strike.includes(` ${p.people[0]} `)) blows.push(seen - at); }
    for (const { client: { counts } } of e.players) { ahead += counts.depth; waited += counts.waited; late += counts.late; pictures += seconds * 60; far.push(...counts.far); }
  }
  const time = pictures / 60, round = (v: number, digits = 1): number => Number(v.toFixed(digits));
  return {
    blow: Math.round(quantile(blows, 0.5)), blow95: Math.round(quantile(blows, 0.95)), own: Math.round(quantile(own, 0.5)), ahead: round(ahead / pictures),
    again: round(far.length / time), far99: round(quantile(far, 0.99), 3), jumps: round((far.filter((f) => f > 0.3).length / time) * 60), waits: round((waited / time) * 100, 2), late: round((late / pictures) * 100, 2),
  };
}
