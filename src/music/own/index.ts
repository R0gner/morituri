/** Plays what the composer writes, bar after bar. */
import type { Going, Player } from '../deck';
import { buildAll, type Take, type Takes } from './instruments';
import { BAR, chance, Composer, STEP, VICTORY, type Note, type Voice } from './score';

/** So many seconds before it sounds a bar is written: longer than any picture takes */
const AHEAD = 0.35;
/** So late a note may still come, otherwise it is left out */
const LATE = 0.05;
/** Brings the whole piece to the loudness of the pieces from the library */
const LOUD = 1.1;

/** Untouched up to 0.6, and from there ever flatter towards 0.86 */
const ROUND = Float32Array.from({ length: 2049 }, (_, i) => { const x = i / 1024 - 1, a = Math.abs(x); return a < 0.6 ? x : Math.sign(x) * (0.6 + 0.26 * Math.tanh((a - 0.6) / 0.26)); });

/** The same for all players of this page */
const takes: Takes = new Map();
let building: Promise<void> | null = null;

export class OwnPlayer implements Player {
  private readonly composer: Composer;
  private readonly random: () => number;
  private readonly out: GainNode;
  /** What is playing hangs on this, so that the victory can take it away */
  private now_: GainNode;
  private mood: Going = 'menu';
  private next = -1;
  private readonly used = new Map<Voice, Take>();
  private stopped = false;

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode, seed: number) {
    this.composer = new Composer(seed);
    this.random = chance(seed + 1);
    this.out = ctx.createGain();
    this.out.gain.value = LOUD;
    // When everybody strikes at once: rounded off, never above -1 dBFS
    const round = ctx.createWaveShaper();
    round.curve = ROUND;
    this.out.connect(round).connect(out);
    this.now_ = this.fresh();
  }
  load(): Promise<void> {
    building ??= buildAll(takes).catch((e: unknown) => { building = null; throw e; });
    return building;
  }
  set(mood: Going, now: number): void {
    if (mood === this.mood) return;
    this.mood = mood;
    // Whoever dies third is answered at once, with the last beat of this bar
    const beat = this.next - 4 * STEP;
    if (mood === 'last' && beat > now) this.play(this.composer.pickup(), beat, now);
  }
  victory(now: number): void {
    this.now_.gain.setTargetAtTime(0, now, 0.03);
    this.now_ = this.fresh();
    this.play(VICTORY.notes, now + 0.05, now);
    this.next = now + 0.05 + VICTORY.bars * BAR;
    this.mood = 'menu';
  }
  advance(now: number): void {
    if (this.stopped || !takes.has('drone')) return;
    if (this.next < 0) this.next = now + 0.1;
    // Somebody was away for a while: the bars in between are not made up for
    while (this.next + BAR < now) this.next += BAR;
    while (this.next < now + AHEAD) {
      this.play(this.composer.bar(this.mood), this.next, now);
      this.next += BAR;
    }
  }
  stop(at: number): void {
    this.stopped = true;
    this.now_.gain.setTargetAtTime(0, at, 0.01);
    setTimeout(() => this.out.disconnect(), Math.max(0, at - this.ctx.currentTime) * 1000 + 200);
  }

  private fresh(): GainNode { const g = this.ctx.createGain(); g.connect(this.out); return g; }
  private play(notes: readonly Note[], from: number, now: number): void {
    for (const note of notes) {
      const at = from + note.step * STEP, take = this.takeOf(note);
      if (!take || at < now - LATE) continue;
      const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      source.buffer = take.buffer;
      source.playbackRate.value = 2 ** ((note.pitch - take.pitch) / 12);
      gain.gain.value = note.gain;
      source.connect(gain).connect(this.now_);
      source.onended = () => gain.disconnect();
      source.start(Math.max(now, at));
    }
  }
  /** Of the nearest pitch one that has not just been played */
  private takeOf({ voice, pitch }: Note): Take | undefined {
    const all = takes.get(voice);
    if (!all) return undefined;
    const near = Math.min(...all.map((t) => Math.abs(t.pitch - pitch))), fit = all.filter((t) => Math.abs(t.pitch - pitch) === near), before = this.used.get(voice);
    const free = fit.length > 1 ? fit.filter((t) => t !== before) : fit, take = free[Math.floor(this.random() * free.length)]!;
    this.used.set(voice, take);
    return take;
  }
}
