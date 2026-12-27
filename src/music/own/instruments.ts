/**
 * The instruments of the arena. Each is built once from oscillators and noise, with the echo of the stands in it, and kept as a buffer:
 * while the game runs only finished buffers are played, which costs next to nothing.
 */
import { chance, type Voice } from './score';

interface Kit { ctx: OfflineAudioContext; out: AudioNode; random: () => number; hz: number; noise(seconds: number): AudioBufferSourceNode }
interface Instrument {
  seconds: number;
  /** Nothing above half of it is left: low instruments need less */
  rate: number;
  /** Pitches in semitones that are built, whatever lies between is played a little faster or slower */
  pitches: readonly number[];
  /** Of each pitch so many that differ a little */
  takes: number;
  /** How much of the echo of the stands */
  echo: number;
  /** At the loudest, all of them brought to the same height before that */
  loud: number;
  /** From left -1 to right 1, the takes spread over it */
  wide: number;
  build(kit: Kit): void;
}
/** The lowest D of each instrument that has one */
const D1 = 36.708, D2 = D1 * 2, D3 = D1 * 4;

const swell = (p: AudioParam, points: readonly (readonly [number, number])[]): void => points.forEach(([t, v], i) => (i ? p.linearRampToValueAtTime(v, t) : p.setValueAtTime(v, t)));
/** Quickly up, and then dying away */
const struck = (p: AudioParam, height: number, fades: number, rise = 0.003): void => { p.setValueAtTime(0, 0); p.linearRampToValueAtTime(height, rise); p.setTargetAtTime(0, rise, fades); };

function tone({ ctx }: Kit, type: OscillatorType, hz: number, to: AudioNode): { osc: OscillatorNode; gain: GainNode } {
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = hz;
  osc.connect(gain).connect(to);
  osc.start();
  return { osc, gain };
}
function filter({ ctx }: Kit, type: BiquadFilterType, hz: number, q: number, to: AudioNode): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  f.Q.value = q;
  f.connect(to);
  return f;
}
/** What a hand or a stick does to it: a short piece of noise */
function touch(kit: Kit, type: BiquadFilterType, hz: number, q: number, height: number, fades: number, at = 0): void {
  const g = kit.ctx.createGain(), n = kit.noise(at + fades * 8);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(height, at + 0.002);
  g.gain.setTargetAtTime(0, at + 0.002, fades);
  g.connect(kit.out);
  n.connect(filter(kit, type, hz, q, g));
}
/** A stretched skin: the lowest tone falls a little after the blow, those above it are not in tune with it */
function skin(kit: Kit, hz: number, falls: number, fades: number, modes: readonly (readonly [number, number])[]): void {
  for (const [ratio, height] of modes) {
    const { osc, gain } = tone(kit, 'sine', hz * ratio, kit.out), f = hz * ratio * (1 + (kit.random() - 0.5) * 0.02);
    osc.frequency.setValueAtTime(f * (1 + falls), 0);
    osc.frequency.setTargetAtTime(f, 0, 0.035);
    struck(gain.gain, height, fades / Math.sqrt(ratio), 0.002);
  }
}
/** Several players who never quite agree, through a mouth that opens */
function brass(kit: Kit, hz: number, players: number, open: readonly (readonly [number, number])[], loud: readonly (readonly [number, number])[]): void {
  const g = kit.ctx.createGain(), mouth = filter(kit, 'lowpass', 300, 0.8, g);
  g.connect(kit.out);
  swell(g.gain, loud);
  swell(mouth.frequency, open);
  for (let i = 0; i < players; i++) {
    const { osc, gain } = tone(kit, 'sawtooth', hz, mouth), off = (kit.random() - 0.5) * 14;
    gain.gain.value = 0.3;
    // They reach the tone from below
    osc.detune.setValueAtTime(off - 60, 0);
    osc.detune.setTargetAtTime(off, 0, 0.06 + kit.random() * 0.04);
    const shake = tone(kit, 'sine', 4.2 + kit.random(), kit.out);
    shake.gain.disconnect();
    shake.gain.gain.value = 5;
    shake.gain.connect(osc.detune);
  }
}

export const INSTRUMENTS: Readonly<Record<Voice, Instrument>> = {
  drone: {
    seconds: 13.2, rate: 16000, pitches: [0], takes: 3, echo: 0.2, loud: 0.17, wide: 0.2,
    build(kit) {
      const g = kit.ctx.createGain(), soft = filter(kit, 'lowpass', 260, 0.7, g);
      g.connect(kit.out);
      swell(g.gain, [[0, 0], [3.4, 1], [9.6, 1], [13, 0]]);
      swell(soft.frequency, [[0, 180], [4 + kit.random() * 4, 480 + kit.random() * 260], [13, 180]]);
      for (const [ratio, height] of [[1, 0.25], [2, 0.5], [2.003, 0.4], [3, 0.35], [2.996, 0.25], [4, 0.2], [6, 0.12]] as const) tone(kit, 'sawtooth', D1 * ratio * (1 + (kit.random() - 0.5) * 0.002), soft).gain.gain.value = height;
      const air = kit.ctx.createGain(), n = kit.noise(13);
      air.gain.value = 0.25;
      n.connect(filter(kit, 'bandpass', 220, 3, air));
      air.connect(g);
    },
  },
  far: {
    seconds: 3.2, rate: 16000, pitches: [0], takes: 3, echo: 1.6, loud: 0.34, wide: 0.5,
    build(kit) { skin(kit, 58 + kit.random() * 8, 0.4, 0.35, [[1, 1], [1.59, 0.3], [2.14, 0.15]]); touch(kit, 'lowpass', 300, 0.5, 0.3, 0.02); },
  },
  dum: {
    seconds: 1.4, rate: 32000, pitches: [0], takes: 4, echo: 0.3, loud: 0.42, wide: 0.35,
    build(kit) { skin(kit, 98 + kit.random() * 5, 0.25, 0.13, [[1, 1], [1.59, 0.35], [2.14, 0.22], [2.65, 0.12]]); touch(kit, 'bandpass', 700, 0.7, 0.35, 0.008); },
  },
  tek: {
    seconds: 0.9, rate: 32000, pitches: [0], takes: 5, echo: 0.3, loud: 0.42, wide: 0.6,
    build(kit) { skin(kit, 330 + kit.random() * 50, 0.05, 0.035, [[1, 0.7], [1.5, 0.5], [2.3, 0.35], [3.6, 0.15]]); touch(kit, 'bandpass', 1900 + kit.random() * 500, 0.8, 0.8, 0.012); },
  },
  skin: {
    seconds: 2.6, rate: 32000, pitches: [0], takes: 5, echo: 0.45, loud: 0.46, wide: 0.3,
    build(kit) { skin(kit, 62 + kit.random() * 6, 0.6, 0.22, [[1, 1], [1.59, 0.6], [2.14, 0.42], [2.65, 0.28], [3.5, 0.16]]); touch(kit, 'lowpass', 900, 0.6, 0.6, 0.012); touch(kit, 'bandpass', 2400, 0.8, 0.16, 0.006); },
  },
  shake: {
    seconds: 0.6, rate: 32000, pitches: [0], takes: 4, echo: 0.2, loud: 0.1, wide: 0.7,
    build(kit) { touch(kit, 'bandpass', 3600 + kit.random() * 900, 0.9, 0.8, 0.018, 0.012); touch(kit, 'bandpass', 2600, 1.2, 0.4, 0.012); },
  },
  horn: {
    seconds: 5.6, rate: 22050, pitches: [0, 3, 7, 12, 16], takes: 2, echo: 0.6, loud: 0.3, wide: 0.3,
    build(kit) { brass(kit, kit.hz, 3, [[0, 160], [0.5, 700], [2, 950 + kit.random() * 200], [4, 300]], [[0, 0], [0.35, 0.8], [1.6, 1], [2.8, 0.7], [4.2, 0]]); },
  },
  blast: {
    seconds: 2.6, rate: 22050, pitches: [0, 3, 7, 11], takes: 2, echo: 0.6, loud: 0.32, wide: 0.3,
    build(kit) { brass(kit, kit.hz, 4, [[0, 250], [0.07, 1400 + kit.random() * 300], [0.5, 700], [1.1, 250]], [[0, 0], [0.05, 1], [0.35, 0.7], [1.2, 0]]); },
  },
  lyre: {
    seconds: 2.8, rate: 32000, pitches: [0, 3, 7, 11], takes: 2, echo: 0.45, loud: 0.32, wide: 0.6,
    build(kit) {
      const from = 0.17 + kit.random() * 0.08, dull = filter(kit, 'lowpass', 2400, 0.4, kit.out);
      for (let n = 1; n <= 10; n++) {
        const { gain } = tone(kit, 'sine', kit.hz * n * Math.sqrt(1 + 0.0002 * n * n), dull);
        struck(gain.gain, Math.abs(Math.sin(Math.PI * n * from)) / n ** 1.15, 0.75 / (1 + 0.45 * n), 0.002);
      }
      touch(kit, 'bandpass', 1300, 1, 0.12, 0.006);
    },
  },
  voices: {
    seconds: 8, rate: 22050, pitches: [0, 5], takes: 2, echo: 1.8, loud: 0.25, wide: 0.4,
    build(kit) {
      const g = kit.ctx.createGain();
      swell(g.gain, [[0, 0], [2.2, 1], [4, 0.8], [6.2, 0]]);
      g.connect(kit.out);
      // Between an O and an A
      for (const [hz, q, height] of [[430, 5, 1], [820, 7, 0.5], [2500, 9, 0.06]] as const) {
        const mouth = kit.ctx.createGain(), form = filter(kit, 'bandpass', hz, q, mouth);
        mouth.gain.value = height;
        mouth.connect(g);
        for (let i = 0; i < 7; i++) {
          const { osc, gain } = tone(kit, 'sawtooth', kit.hz * (i % 3 === 2 ? 1.5 : 1) * (i === 6 ? 0.5 : 1), form), shake = tone(kit, 'sine', 4.6 + kit.random() * 1.2, g);
          gain.gain.value = 0.2;
          osc.detune.value = (kit.random() - 0.5) * 26;
          shake.gain.disconnect();
          shake.gain.gain.value = 9 + kit.random() * 8;
          shake.gain.connect(osc.detune);
        }
      }
    },
  },
  iron: {
    seconds: 2.4, rate: 32000, pitches: [0], takes: 4, echo: 0.6, loud: 0.2, wide: 0.8,
    build(kit) {
      const hz = 390 + kit.random() * 90, dull = filter(kit, 'lowpass', 3000, 0.5, kit.out);
      for (const [ratio, height, fades] of [[1, 0.7, 0.3], [2.32, 0.5, 0.22], [3.11, 0.4, 0.15], [4.25, 0.3, 0.1], [6.63, 0.15, 0.05]] as const) struck(tone(kit, 'sine', hz * ratio * (1 + kit.random() * 0.03), dull).gain.gain, height, fades, 0.001);
      touch(kit, 'bandpass', 2200, 0.7, 0.5, 0.006);
    },
  },
  chain: {
    seconds: 1.8, rate: 32000, pitches: [0], takes: 3, echo: 0.5, loud: 0.15, wide: 0.7,
    build(kit) { for (let i = 0, at = 0; i < 9; i++, at += 0.03 + kit.random() * 0.07) touch(kit, 'bandpass', 1500 + kit.random() * 1800, 9, 1.2 * (0.4 + kit.random() * 0.6), 0.02, at); },
  },
};
/** Two octaves lie between the horns and the voices */
const LOWEST: Partial<Record<Voice, number>> = { horn: D2, blast: D2, lyre: D3, voices: D3 };

/** The echo of a round of stone, without its bright part */
function echoOf(ctx: OfflineAudioContext, random: () => number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 1.9), out = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = out.getChannelData(c), early = [0.019, 0.033, 0.047, 0.071].map((t) => Math.floor((t + random() * 0.008) * ctx.sampleRate));
    let low = 0, sum = 0;
    for (let i = 0; i < length; i++) {
      const t = i / ctx.sampleRate;
      low += ((random() * 2 - 1) - low) * Math.min(1, (0.55 * Math.exp(-t * 1.6) + 0.06) * (32000 / ctx.sampleRate));
      data[i] = low * Math.exp(-t * 3.4) * Math.min(1, t / 0.02);
    }
    for (const i of early) data[i]! += 0.6;
    for (const v of data) sum += v * v;
    for (let i = 0; i < length; i++) data[i]! /= Math.sqrt(sum);
  }
  return out;
}

export interface Take { buffer: AudioBuffer; pitch: number }
export type Takes = Map<Voice, Take[]>;

async function build(voice: Voice, pitch: number, take: number): Promise<Take> {
  const it = INSTRUMENTS[voice], random = chance(take * 7919 + pitch * 104729 + voice.length * 31 + voice.charCodeAt(0));
  const ctx = new OfflineAudioContext(2, Math.floor(it.seconds * it.rate), it.rate);
  const dry = ctx.createGain(), side = ctx.createStereoPanner(), wet = ctx.createGain(), room = ctx.createConvolver();
  side.pan.value = it.takes > 1 ? it.wide * ((take / (it.takes - 1)) * 2 - 1) : 0;
  room.normalize = false;
  room.buffer = echoOf(ctx, random);
  wet.gain.value = it.echo * 0.5;
  dry.connect(side).connect(ctx.destination);
  dry.connect(wet).connect(room).connect(ctx.destination);
  it.build({
    ctx, out: dry, random, hz: (LOWEST[voice] ?? D1) * 2 ** (pitch / 12),
    noise(seconds) {
      const source = ctx.createBufferSource(), buffer = ctx.createBuffer(1, Math.ceil(seconds * ctx.sampleRate) + 1, ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
      source.buffer = buffer;
      source.start();
      return source;
    },
  });
  const buffer = await ctx.startRendering();
  finish(buffer, it.loud);
  return { buffer, pitch };
}
/** All as loud as the table says, and the end without a click */
function finish(buffer: AudioBuffer, loud: number): void {
  const sides = [buffer.getChannelData(0), buffer.getChannelData(1)], fade = Math.floor(buffer.sampleRate * 0.15);
  let peak = 1e-6;
  for (const data of sides) for (const v of data) peak = Math.max(peak, Math.abs(v));
  for (const data of sides) for (let i = 0; i < data.length; i++) data[i]! *= (loud / peak) * Math.min(1, (data.length - 1 - i) / fade);
}

/** One after the other, so that the game does not notice. What is needed first comes first. */
export async function buildAll(into: Takes): Promise<void> {
  const voices = Object.keys(INSTRUMENTS) as Voice[];
  for (const voice of voices) {
    const { pitches, takes } = INSTRUMENTS[voice], done: Take[] = [];
    for (let take = 0; take < takes; take++) for (const pitch of pitches) done.push(await build(voice, pitch, take));
    into.set(voice, done);
  }
}
