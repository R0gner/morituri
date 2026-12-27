/** Pieces from a free library, cut to loops of whole bars. A change comes with the next bar of the piece that is playing. */
import type { Going, Player } from './deck';

const FILES = import.meta.glob<string>('/public/music/*.mp3', { query: '?url', import: 'default', eager: true });

type Name = 'menu' | 'fight1' | 'fight2' | 'fight3' | 'last' | 'victory';
/** Seconds of the loop and how many bars it has. Around it lies a little of its other end, so it does not matter how much a browser leaves out at the beginning. */
const PIECES: Record<Name, { loop: number; bars: number }> = {
  menu: { loop: 81.5909, bars: 26 }, fight1: { loop: 81.1078, bars: 36 }, fight2: { loop: 79.2512, bars: 34 }, fight3: { loop: 80.0003, bars: 40 }, last: { loop: 53.3337, bars: 28 }, victory: { loop: 0, bars: 0 },
};
const PAD = 0.12;
const FIGHTS: readonly Name[] = ['fight1', 'fight2', 'fight3'];
/** After so many seconds the next silence brings another piece for the fight */
const ENOUGH = 75;
/** Little of it lies above 10 kHz, and half the size is enough for phones */
const RATE = 24000;
/** Calm is the piece of the fight behind a wall */
const CALM_HZ = 420, OPEN = 11000;
/** The files are all as loud as each other, but a menu is no fight */
const LOUD: Record<Going, number> = { menu: 0.45, calm: 0.45, fight: 0.85, last: 1.1 };
/** Seconds until the next bar when nothing plays that has bars, and how fast one goes and the other comes */
const FADE = { in: 0.05, out: 0.12, soft: 0.7 };
/** Seconds of the victory until the menu comes in below it */
const VICTORY = 9;

interface Playing { name: Name; source: AudioBufferSourceNode; gain: GainNode; wall: BiquadFilterNode; began: number; offset: number }

export class LibraryPlayer implements Player {
  private readonly buffers = new Map<Name, AudioBuffer>();
  private readonly asked = new Map<Name, Promise<void>>();
  private playing: Playing | null = null;
  private wanted: Going | null = null;
  private fight: number;
  /** Where the piece of the fight goes on, and how long it has been heard */
  private place = 0;
  private heard = 0;
  private free = 0;
  private stopped = false;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, seed: number) { this.fight = seed % FIGHTS.length; }

  async load(): Promise<void> {
    await this.get('menu');
    for (const name of [FIGHTS[this.fight]!, 'last', 'victory'] as const) await this.get(name);
  }
  /** Everything at once, for measuring */
  async loadAll(): Promise<void> { await Promise.all((Object.keys(PIECES) as Name[]).map((n) => this.get(n))); }

  set(mood: Going, now: number): void {
    const before = this.wanted;
    this.wanted = mood;
    // A new round after a silence: time for another piece?
    if (before !== 'calm' && mood === 'calm' && this.heard > ENOUGH) this.another();
    this.advance(now);
  }
  victory(now: number): void {
    this.end(now, 0.03);
    this.wanted = 'menu';
    const buffer = this.buffers.get('victory');
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.out);
    source.start(now + 0.03);
    this.free = now + VICTORY;
  }
  advance(now: number): void {
    const { wanted, playing } = this;
    if (this.stopped || !wanted || now < this.free) return;
    const name = this.nameOf(wanted), buffer = this.buffers.get(name);
    if (!buffer) { void this.get(name).catch(() => undefined); return; }
    if (playing?.name === name) { this.shade(playing, wanted, now); return; }
    const at = playing ? this.nextBar(playing, now) : now + 0.02, sudden = wanted === 'last';
    if (playing) this.end(at, sudden ? FADE.out : FADE.soft, at);
    this.start(name, buffer, at, wanted, sudden ? FADE.in : FADE.soft);
    this.free = at + 0.05;
  }
  stop(at: number): void {
    this.stopped = true;
    this.end(at, 0.01);
  }

  private nameOf(mood: Going): Name { return mood === 'menu' ? 'menu' : mood === 'last' ? 'last' : FIGHTS[this.fight]!; }
  private another(): void {
    this.fight = (this.fight + 1) % FIGHTS.length;
    this.place = this.heard = 0;
    // Phones have little room: only one piece of the fight at a time
    for (const name of FIGHTS) if (name !== FIGHTS[this.fight] && name !== this.playing?.name && this.buffers.delete(name)) this.asked.delete(name);
  }
  private nextBar({ name, began, offset }: Playing, now: number): number {
    const bar = PIECES[name].loop / PIECES[name].bars, since = now + 0.03 - began + offset;
    return began - offset + Math.ceil(since / bar) * bar;
  }
  private start(name: Name, buffer: AudioBuffer, at: number, mood: Going, pace: number): void {
    const { ctx } = this, source = ctx.createBufferSource(), gain = ctx.createGain(), wall = ctx.createBiquadFilter(), { loop } = PIECES[name];
    const offset = FIGHTS.includes(name) ? this.place : 0;
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = PAD;
    source.loopEnd = PAD + loop;
    wall.type = 'lowpass';
    wall.frequency.value = mood === 'calm' ? CALM_HZ : OPEN;
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(LOUD[mood], at, pace);
    source.connect(wall).connect(gain).connect(this.out);
    source.start(at, PAD + offset);
    this.playing = { name, source, gain, wall, began: at, offset };
    this.shaded = mood;
  }
  private shaded: Going | null = null;
  /** From calm to the fight and back it is the same piece */
  private shade(playing: Playing, mood: Going, now: number): void {
    if (this.shaded === mood) return;
    this.shaded = mood;
    const at = this.nextBar(playing, now), calm = mood === 'calm';
    playing.gain.gain.setTargetAtTime(LOUD[mood], at, calm ? 0.6 : 0.1);
    playing.wall.frequency.setTargetAtTime(calm ? CALM_HZ : OPEN, at, calm ? 0.4 : 0.15);
  }
  private end(at: number, pace: number, until = at): void {
    const { playing } = this;
    if (!playing) return;
    const { loop } = PIECES[playing.name];
    if (FIGHTS.includes(playing.name)) { this.place = (until - playing.began + playing.offset) % loop; this.heard += until - playing.began; }
    playing.gain.gain.cancelScheduledValues(at);
    playing.gain.gain.setTargetAtTime(0, at, pace);
    playing.source.stop(at + pace * 9);
    playing.source.onended = () => playing.gain.disconnect();
    this.playing = null;
  }
  private get(name: Name): Promise<void> {
    let going = this.asked.get(name);
    if (!going) this.asked.set(name, going = this.fetch(name).catch((e: unknown) => { this.retry(name); throw e; }));
    return going;
  }
  private retry(name: Name): void { setTimeout(() => this.asked.delete(name), 20_000); }
  private async fetch(name: Name): Promise<void> {
    const answer = await fetch(FILES[`/public/music/${name}.mp3`]!);
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    const data = await answer.arrayBuffer(), small = new OfflineAudioContext(2, 1, RATE);
    // The old form with functions, Safari did not know the other one for long
    this.buffers.set(name, await new Promise<AudioBuffer>((done, wrong) => { void small.decodeAudioData(data, done, wrong); }));
  }
}
