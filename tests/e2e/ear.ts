/**
 * Nobody here can hear the game, so this listens to it: the page plays real rounds step by step, and everything that would go to the loudspeaker is
 * rendered without a clock. Then it finds what clinks: something short with a pitch above 800 Hz, that suddenly stands out from everything around it.
 */
import type { Page } from '@playwright/test';
import { packs } from '../unit/sound/made';
import { started } from './helpers';

export interface Heard { recipe: string; at: number; gain: number }
export interface Clink { at: number; hz: number; db: number }
export interface Listened {
  clinks: Clink[];
  /** Loudness of every second */
  seconds: number[];
  /** What was started, by the name the sounds and the music give their buffers */
  heard: Heard[];
  /** What happened in the fight */
  events: { type: string; at: number }[];
  states: { at: number; phase: string; match: boolean }[];
}
export interface Wanted { people: number; seconds: number; seed: number; only?: 'sounds' | 'crowd' | 'music'; /** The first round decides the match */ short?: boolean; /** With finished sounds: small made-up ones, or these */ files?: 'made' | Buffer }

export async function listen(page: Page, { people, seconds, seed, only, short = false, files }: Wanted): Promise<Listened> {
  if (files) {
    await page.route('**/made/fight', (route) => route.fulfill({ body: files === 'made' ? packs().fight : files }));
    await page.addInitScript(() => Object.assign(window, { recordedSounds: { fight: '/made/fight' } }));
  }
  const loud = (of: 'sounds' | 'crowd' | 'music', usual: number): number => (!only || only === of ? usual : 0);
  await page.addInitScript(({ length, options, by }) => {
    localStorage.setItem('morituri', JSON.stringify(options));
    let chance = by;
    Math.random = () => { chance = (Math.imul(chance, 1664525) + 1013904223) >>> 0; return chance / 2 ** 32; };
    // The page gets one context without a clock, that says it is running
    const Offline = OfflineAudioContext, render = Offline.prototype.startRendering, state = { ctx: null as OfflineAudioContext | null, busy: 0, now: 0, heard: [] as { recipe: string; at: number; gain: number }[] };
    Offline.prototype.startRendering = function () { state.busy++; return render.call(this).finally(() => { state.busy--; }); };
    window.AudioContext = function () {
      const ctx = new Offline(2, length * 48000, 48000);
      Object.defineProperty(ctx, 'state', { get: () => 'running' });
      return state.ctx = ctx;
    } as unknown as typeof AudioContext;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...when) {
      if (this.context === state.ctx) state.heard.push({ recipe: (this.buffer as AudioBuffer & { of?: string }).of ?? 'noise', at: when[0] ?? 0, gain: 1 });
      start.apply(this, when);
    };
    performance.now = () => state.now * 1000;
    Object.assign(window, { ear: { state, render, resume: Offline.prototype.resume } });
  }, { length: seconds, by: seed, options: { version: 2, goal: { kind: 'first', rounds: 5 }, sounds: loud('sounds', 8), crowd: loud('crowd', 6), music: loud('music', 6), musicKind: 'own' } });
  await page.goto(`/?draw=off&seed=${seed}#play=bots&arena=sands&people=${people}`);
  await started(page);
  await page.keyboard.press('Shift');
  return page.evaluate(async ([length, once]) => {
    const { state, render, resume } = (window as unknown as { ear: { state: { ctx: OfflineAudioContext; busy: number; now: number; heard: Heard[] }; render: () => Promise<AudioBuffer>; resume: () => Promise<void> } }).ear;
    type Heard = { recipe: string; at: number; gain: number };
    const { game } = window.morituri, { ctx } = state, events: { type: string; at: number }[] = [], states: { at: number; phase: string; match: boolean }[] = [];
    const rest = (): Promise<void> => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = () => done(); c.port2.postMessage(0); });
    const quiet = async (): Promise<void> => { for (let calm = 0; calm < 4;) { await rest(); calm = state.busy ? 0 : calm + 1; } };
    const parts = (game as unknown as { options: { parts: { begin(): void; show(frame: { events: { type: string }[]; world: { phase: string }; end?: { match: boolean } }): void }[] } }).options.parts;
    parts.push({ begin() {}, show(frame) {
      for (const e of frame.events) events.push({ type: e.type, at: state.now });
      const { phase } = frame.world, match = !!frame.end?.match;
      const was = states[states.length - 1];
      if (was?.phase !== phase || was.match !== match) states.push({ at: state.now, phase, match });
    } });
    game.auto = false;
    if (once) Object.assign(game.match!.options.goal, { rounds: 1 });
    // All instruments are built before the first bar
    await new Promise((done) => setTimeout(done, 4000));
    await quiet();
    const steps = length * 60 - 2;
    const go = (i: number): void => {
      if (i > steps) return;
      void ctx.suspend(i / 60).then(async () => {
        state.now = i / 60;
        game.step(1);
        await (state.busy ? quiet() : rest());
        go(i + 1);
        void resume.call(ctx);
      });
    };
    go(1);
    const sound = await render.call(ctx);

    // Third octaves from 400 Hz up, every 5 ms. Above 800 Hz something clinks where one of them jumps up out of what it was before, and stands out
    // from what is an octave below and above it: a pitch does, and noise, a thud and voices do not.
    const n = 1024, hop = 240, rate = 48000, data = new Float32Array(sound.length);
    for (let c = 0; c < 2; c++) sound.getChannelData(c).forEach((v, i) => { data[i]! += v / 2; });
    const edges = Array.from({ length: 17 }, (_, i) => Math.round((400 * 2 ** (i / 3)) / (rate / n))), frames: Float32Array[] = [];
    const re = new Float64Array(n), im = new Float64Array(n), hann = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    const fft = (): void => {
      for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const t = re[i]!; re[i] = re[j]!; re[j] = t; } }
      for (let size = 2; size <= n; size *= 2) for (let k = 0; k < size / 2; k++) {
        const a = (-2 * Math.PI * k) / size, wr = Math.cos(a), wi = Math.sin(a);
        for (let s = k; s < n; s += size) { const b = s + size / 2, tr = wr * re[b]! - wi * im[b]!, ti = wr * im[b]! + wi * re[b]!; re[b] = re[s]! - tr; im[b] = im[s]! - ti; re[s]! += tr; im[s]! += ti; }
      }
    };
    for (let at = 0; at + n < data.length; at += hop) {
      for (let i = 0; i < n; i++) { re[i] = data[at + i]! * hann[i]!; im[i] = 0; }
      fft();
      frames.push(Float32Array.from({ length: 16 }, (_, b) => { let sum = 0; for (let k = edges[b]!; k < edges[b + 1]!; k++) sum += re[k]! ** 2 + im[k]! ** 2; return 10 * Math.log10((sum * 16) / (3 * n * n) + 1e-10); }));
    }
    const clinks: { at: number; hz: number; db: number }[] = [];
    for (let f = 14, last = -99; f < frames.length - 4; f++) {
      if (f - last < 8) continue;
      let best = -1, high = -45;
      for (let b = 3; b < 13; b++) {
        const v = frames[f]![b]!;
        if (v <= high || v < frames[f - 1]![b]! || v < frames[f + 1]![b]!) continue;
        let before = 0;
        for (let i = 6; i < 14; i++) before += 10 ** (frames[f - i]![b]! / 10) / 8;
        if (v - 10 * Math.log10(before + 1e-10) > 9 && v - Math.max(frames[f]![b - 3]!, frames[f]![b + 3]!) > 7) { best = b; high = v; }
      }
      if (best >= 0) { clinks.push({ at: (f * hop + n / 2) / rate, hz: Math.round(400 * 2 ** ((best + 0.5) / 3)), db: Math.round(high) }); last = f; }
    }
    const loud = Array.from({ length }, (_, s) => { let sum = 0; for (let i = s * rate; i < (s + 1) * rate; i++) sum += data[i]! ** 2; return Math.round(10 * Math.log10(sum / rate + 1e-10)); });
    return { clinks, seconds: loud, heard: state.heard, events, states };
  }, [seconds, short] as const);
}
