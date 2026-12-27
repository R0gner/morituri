/** What both kinds of music have in common: a player, and a hand on its loudness for the last kill. */
import type { Mood } from './mood';

export type Going = Exclude<Mood, 'silent' | 'victory'>;

/** Every time is one of the audio context, so that a test can play ten minutes at once */
export interface Player {
  /** Loads or renders. The music may be asked for before that, then it comes in when it is there. */
  load(): Promise<void>;
  /** From the next bar on */
  set(mood: Going, now: number): void;
  /** At once, and then on as in the menu */
  victory(now: number): void;
  /** Often, at least three times a second */
  advance(now: number): void;
  stop(now: number): void;
}

/** Seconds until about two thirds of the way are done */
const PACE = { away: 0.07, back: 0.8, victory: 0.02, change: 0.5 };

export class Deck {
  private mood: Mood | null = null;
  private readonly hand: GainNode;

  constructor(ctx: BaseAudioContext, readonly player: Player, out: AudioNode, bus: GainNode) {
    this.hand = bus;
    bus.gain.value = 0;
    bus.connect(out);
    // The first music comes in quietly as well
    bus.gain.setTargetAtTime(1, ctx.currentTime, PACE.back);
  }
  set(mood: Mood, now: number): void {
    const before = this.mood;
    if (mood === before) return;
    this.mood = mood;
    // Nobody hears how it changes back to calm
    if (mood === 'silent') { this.move(0, now, PACE.away); this.player.set('calm', now); return; }
    if (mood === 'victory') { this.move(1, now, PACE.victory); this.player.victory(now); return; }
    if (before === 'silent') this.move(1, now, PACE.back);
    this.player.set(mood, now);
  }
  stop(now: number): void {
    this.move(0, now, PACE.change);
    this.player.stop(now + PACE.change * 6);
  }
  private move(to: number, now: number, pace: number): void {
    this.hand.gain.cancelScheduledValues(now);
    this.hand.gain.setTargetAtTime(to, now, pace);
  }
}
