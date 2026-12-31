/**
 * The audience from finished sounds: two loops of different lengths all the time, each calm and excited, a cry at every kill with single voices,
 * shields and drums at random, and long cheering at the end that goes on into the tally. `Mood` and `Cries` decide, `Audience` plays.
 * What has no files stays with the drawn one (crowd.ts). It has a clock of its own: slow motion does not stretch it into a groan.
 */
import type { World } from '../sim';
import type { CrowdCue } from './events';
import { ALL, type Ready, type Recordings } from './files';

/**
 * Decibels for the files as they are. MORE: the volume of the audience is lower than that of the blows. Measured in whole fights with everything as
 * it is set at first: the murmur lies a little below steps and swords, a cry at a kill is as loud as the blow, and the cheering at the end louder.
 */
export const MORE = 3;
const DB = { bed: -12.5, excited: 0.5, swell: 0.5, alone: 3, cry: -1.8, again: 0.6, win: -3 };
/** Seconds: kills this close are one cry, and so close they are a row */
const SAME = 0.35, ROW = 4;
const RISES = 0.6, FALLS = 0.08, KILL = 0.35;

type Range = readonly [from: number, to: number];
interface Accent { chance: number; row: number; delay: Range; db: number; jitter: number; rate: Range; pan: Range }
type Kind = 'drum' | 'shield' | 'shout';
/** What is mixed into a cry. row: the chance when several die in a row or only two are left. pan: how far to one side. */
export const ACCENTS: Readonly<Record<'kill' | 'win', Readonly<Record<Kind, Accent>>>> = {
  kill: {
    drum: { chance: 0.4, row: 0.75, delay: [0.035, 0.075], db: -5.8, jitter: 1, rate: [0.96, 1.03], pan: [0, 0.18] },
    shield: { chance: 0.55, row: 0.55, delay: [0.08, 0.18], db: -5.8, jitter: 1.5, rate: [0.94, 1.06], pan: [0.3, 0.55] },
    shout: { chance: 0.45, row: 0.45, delay: [0.11, 0.21], db: -7, jitter: 1.5, rate: [0.95, 1.06], pan: [0.35, 0.6] },
  },
  win: {
    drum: { chance: 0.85, row: 0.85, delay: [0.08, 0.12], db: -5, jitter: 0, rate: [0.96, 1.03], pan: [0, 0.15] },
    shield: { chance: 0.75, row: 0.75, delay: [0.22, 0.38], db: -6, jitter: 0, rate: [0.94, 1.06], pan: [0.4, 0.4] },
    shout: { chance: 0.6, row: 0.6, delay: [0.35, 0.55], db: -7, jitter: 0, rate: [0.95, 1.06], pan: [0.45, 0.45] },
  },
};
const KINDS = ['drum', 'shield', 'shout'] as const;

const living = (world: World): number => world.fighters.filter((f) => f.state !== 'dead').length;

/** How excited they are, from 0 to 1, and how far their murmur steps back behind a cry */
export class Mood {
  level = 0;
  private wanted = 0;
  private ducks = { db: 0, from: -99, holds: 0, release: 1 };

  begin(): void { this.wanted = 0; }
  /** Somebody comes close to it */
  stir(by: number): void { this.wanted = Math.min(1, this.wanted + by); }
  kill(now: number): void { this.stir(KILL); this.duck({ db: -3.2, from: now, holds: 0.45, release: 1.5 }); }
  win(now: number): void { this.duck({ db: -5, from: now, holds: 2, release: 2.5 }); }
  private duck(next: Mood['ducks']): void { if (next.db <= this.duckedBy(next.from)) this.ducks = next; }
  duckedBy(now: number): number {
    const { db, from, holds, release } = this.ducks;
    return db * Math.max(0, Math.min(1, 1 - (now - from - holds) / release));
  }

  /** They never calm down below this while it is that close */
  static floor(world: World): number {
    if (world.phase !== 'fight') return 0;
    const left = living(world), close = world.edge > 0 || world.fighters.some((f) => f.state === 'down' || f.state === 'pinned');
    if (left <= 2) return close ? 0.8 : 0.55;
    if (close) return 0.55;
    return left * 2 <= world.fighters.length ? 0.25 : 0;
  }
  next(world: World, seconds: number): void {
    const over = world.phase === 'over', floor = Mood.floor(world);
    this.wanted = this.wanted < floor ? Math.min(floor, this.wanted + RISES * seconds) : Math.max(over ? Math.min(this.wanted, 0.1) : floor, this.wanted - (over ? 0.22 : FALLS) * seconds);
    this.level += (this.wanted - this.level) * (1 - Math.exp(-seconds / 0.15));
  }
}

/** One finished sound, once. delay: seconds from now */
export interface Shot { clip: Ready; delay: number; db: number; rate: number; pan: number }

/** What is heard at a kill and at the end, and that it is not the same as just before */
export class Cries {
  private readonly heard = new Map<string, Ready[]>();
  private last = -99;
  private kinds: { at: number; which: Kind[] } = { at: -99, which: [] };
  constructor(private readonly files: Recordings, private readonly chance: () => number = () => Math.random()) {}

  private within([from, to]: Range): number { return from + (to - from) * this.chance(); }
  /** One of them, and none of the last ones as long as there are others */
  private pick(name: string, all: readonly Ready[], memory: number): Ready | null {
    const before = (this.heard.get(name) ?? []).slice(0, Math.min(memory, all.length - 1)), others = all.filter((c) => !before.includes(c));
    const clip = others[Math.min(others.length - 1, Math.floor(this.chance() * others.length))] ?? null;
    if (clip) this.heard.set(name, [clip, ...before].slice(0, memory));
    return clip;
  }
  private accents(at: 'kill' | 'win', row: boolean, without: readonly Kind[] = []): Shot[] {
    const all = this.files.of('killLayer'), side = this.chance() < 0.5 ? -1 : 1, sides: Record<Kind, number> = { drum: this.chance() < 0.5 ? -1 : 1, shield: side, shout: -side };
    // Whoever has chosen a single one wants to hear that one
    const single = this.files.chosen.killLayer !== ALL;
    const which = KINDS.filter((kind) => !without.includes(kind) && all.some((c) => c.take.startsWith(kind)) && (single || this.chance() < ACCENTS[at][kind][row ? 'row' : 'chance']));
    if (at === 'kill' && !row && which.length > 2) which.splice(Math.floor(this.chance() * which.length), 1);
    return which.flatMap((kind) => {
      const { delay, db, jitter, rate, pan } = ACCENTS[at][kind], clip = this.pick(kind, all.filter((c) => c.take.startsWith(kind)), 1);
      return clip ? [{ clip, delay: this.within(delay), db: db + this.within([-jitter, jitter]), rate: this.within(rate), pan: sides[kind] * this.within(pan) }] : [];
    });
  }

  /** null: that was the same moment as the last one, and the same cry is for both */
  kill(now: number, left: number): { cry: Shot | null; accents: Shot[] } | null {
    const since = now - this.last;
    if (since < SAME) return null;
    this.last = now;
    const row = since < ROW, clip = this.pick('killCheer', this.files.of('killCheer'), 2), accents = this.accents('kill', row || left <= 2);
    this.kinds = { at: now, which: accents.map(({ clip: { take } }) => KINDS.find((k) => take.startsWith(k))!) };
    return { cry: clip && { clip, delay: this.within([0.045, 0.075]), db: DB.cry + (row ? DB.again : 0) + this.within([-0.8, 0.5]), rate: this.within([0.97, 1.03]), pan: 0 }, accents };
  }
  win(now: number): { cry: Shot | null; accents: Shot[] } {
    const clip = this.pick('winCheer', this.files.of('winCheer'), 1);
    // The last kill was just now: what it has brought is not heard twice
    return { cry: clip && { clip, delay: this.within([0.06, 0.09]), db: DB.win, rate: this.within([0.985, 1.015]), pan: 0 }, accents: clip ? this.accents('win', false, now - this.kinds.at < 1 ? this.kinds.which : []) : [] };
  }
}

interface Playing { gain: GainNode; until: number }
interface Loop { clip: Ready; source: AudioBufferSourceNode; gain: GainNode }
const factor = (db: number): number => 10 ** (db / 20);

export class Audience {
  private readonly mood = new Mood();
  private readonly cries: Cries;
  private readonly loops = new Map<AudioBuffer, Loop>();
  /** When each pair would have been at its beginning: the calm and the excited one always say the same */
  private readonly starts = new Map<string, number>();
  private kills: Playing[] = [];
  private wins: Playing[] = [];
  private last = -1;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode, private readonly files: Recordings) { this.cries = new Cries(files); }

  begin(): void {
    this.mood.begin();
    // The cheering has gone on through the tally until here
    for (const p of this.wins) this.fade(p, 0, 0.4);
    this.wins = [];
  }

  react(cue: CrowdCue, world: World): void {
    const now = this.ctx.currentTime;
    switch (cue) {
      case 'roar': return this.kill(now, living(world));
      case 'cheer': return this.win(now);
      case 'excitement': return this.mood.stir(0.03);
      case 'gasp': return this.mood.stir(0.08);
      case 'angry': return this.mood.stir(0.3);
      default: return;
    }
  }
  private kill(now: number, left: number): void {
    const next = this.cries.kill(now, left);
    if (!next) return this.mood.stir(KILL / 2);
    this.mood.kill(now);
    // Two at most, and the older one steps back
    this.kills = this.kills.filter((p) => p.until > now);
    if (!next.cry) this.files.heard?.('killCheer', '');
    if (next.cry) {
      this.kills.forEach((p, i) => this.fade(p, i < this.kills.length - 1 ? 0 : factor(-3), 0.07));
      this.kills = [...this.kills.slice(-1), this.shoot(next.cry, now)];
    }
    for (const shot of next.accents) this.shoot(shot, now);
  }
  private win(now: number): void {
    const { cry, accents } = this.cries.win(now);
    if (!cry) { this.files.heard?.('winCheer', ''); return; }
    this.mood.win(now);
    for (const p of this.kills) this.fade(p, factor(-4), 0.15);
    for (const p of this.wins) this.fade(p, 0, 0.15);
    this.wins = [cry, ...accents].map((shot) => this.shoot(shot, now));
  }
  private shoot({ clip, delay, db, rate, pan }: Shot, now: number): Playing {
    const { ctx } = this, source = ctx.createBufferSource(), level = ctx.createGain(), gain = ctx.createGain(), side = ctx.createStereoPanner(), until = now + delay + clip.length / rate;
    source.buffer = clip.buffer;
    source.playbackRate.value = rate;
    level.gain.value = factor(db + MORE);
    side.pan.value = pan;
    source.connect(level).connect(gain).connect(side).connect(this.out);
    source.onended = () => side.disconnect();
    source.start(now + delay, clip.from, clip.length);
    this.files.heard?.(clip.slot, clip.take);
    return { gain, until };
  }
  /** to: of what it is now. seconds: after three times that it is there */
  private fade({ gain }: Playing, to: number, seconds: number): void { gain.gain.setTargetAtTime(to, this.ctx.currentTime, seconds); }

  /** Every picture */
  update(world: World): void {
    const now = this.ctx.currentTime, seconds = this.last < 0 ? 0 : Math.min(0.25, now - this.last);
    this.last = now;
    this.mood.next(world, seconds);
    const wanted = this.files.of('crowdBed'), pairs = new Set(wanted.map((c) => c.take)).size;
    for (const [buffer, loop] of this.loops) if (!wanted.includes(loop.clip)) {
      loop.gain.gain.setTargetAtTime(0, now, 0.15);
      loop.source.stop(now + 1);
      this.loops.delete(buffer);
    }
    for (const clip of wanted) if (!this.loops.has(clip.buffer)) this.loops.set(clip.buffer, this.loop(clip, now));
    const e = this.mood.level, usual = MORE + DB.bed + DB.swell * e + this.mood.duckedBy(now) + (pairs === 1 ? DB.alone : 0);
    for (const { clip, gain } of this.loops.values()) {
      // Whatever has no other half is heard all the time, and swells by itself
      const half = wanted.some((c) => c.take === clip.take && !!c.excited !== !!clip.excited), share = clip.excited ? Math.sin((Math.PI / 2) * e) : Math.cos((Math.PI / 2) * e);
      gain.gain.setTargetAtTime(factor(usual + (clip.excited ? DB.excited : 0) + (half ? 0 : 3 * e)) * (half ? share : 1), now, 0.06);
    }
  }
  private loop(clip: Ready, now: number): Loop {
    const { ctx } = this, source = ctx.createBufferSource(), gain = ctx.createGain();
    // Each pair begins somewhere else, so their seams never meet
    const start = this.starts.get(clip.take) ?? now - clip.length * (0.2 + 0.6 * Math.random());
    this.starts.set(clip.take, start);
    Object.assign(source, { buffer: clip.buffer, loop: true, loopStart: clip.from, loopEnd: clip.from + clip.length });
    gain.gain.value = 0;
    source.connect(gain).connect(this.out);
    source.onended = () => gain.disconnect();
    source.start(now, clip.from + ((now - start) % clip.length));
    this.files.heard?.(clip.slot, clip.take);
    return { clip, source, gain };
  }

  dispose(): void {
    for (const p of [...this.kills, ...this.wins]) this.fade(p, 0, 0.02);
    for (const { source, gain } of this.loops.values()) { gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02); source.stop(this.ctx.currentTime + 0.1); }
    this.loops.clear();
  }
}
