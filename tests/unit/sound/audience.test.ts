/** The audience from finished sounds: how excited it is, what is mixed into a cry, and what it plays. */
import { expect, test } from 'vitest';
import { ARENAS, createWorld, type World } from '../../../src/sim';
import { Mood } from '../../../src/mood';
import { Audience, Cries, Ducks, type Shot } from '../../../src/sound/audience';
import { ALL, Recordings, type Clip } from '../../../src/sound/files';
import { FIGHT } from './made';

const fight = (people: number, dead = 0): World => {
  const world = createWorld({ arena: ARENAS[0]!.large, people: Array.from({ length: people }, (_, i) => `p${i}`), seed: 1 });
  world.phase = 'fight';
  for (const f of world.fighters) f.state = f.id < dead ? 'dead' : 'free';
  return world;
};
const chances = (seed: number) => (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
function all(): Recordings {
  const files = new Recordings();
  for (const { clip } of FIGHT) files.add({ ...(clip as unknown as Clip), buffer: {} as AudioBuffer });
  for (const kind of ['drum', 'shield', 'shout']) files.add({ ...(files.all('killLayer')[0]!), take: `${kind}2`, buffer: {} as AudioBuffer });
  Object.assign(files.chosen, { killCheer: ALL, killLayer: ALL, winCheer: ALL, crowdBed: ALL });
  return files;
}
const passes = (mood: Mood, world: World, seconds: number): number => { for (let i = 0; i < seconds * 60; i++) mood.next(world, 1 / 60); return mood.level; };

test('they swell at a kill, calm down again, and never below what the fight is', () => {
  const mood = new Mood(), many = fight(8);
  expect(passes(mood, many, 5)).toBeCloseTo(0);
  mood.react('roar');
  expect(passes(mood, many, 0.5)).toBeGreaterThan(0.25);
  expect(passes(mood, many, 6)).toBeLessThan(0.02);
  expect(passes(mood, fight(8, 6), 20)).toBeCloseTo(0.55);
  const close = fight(8, 6);
  close.fighters[7]!.state = 'pinned';
  expect(passes(mood, close, 3)).toBeCloseTo(0.8);
  // With others left as well somebody on the ground is something to see
  const down = fight(8);
  down.fighters[3]!.state = 'down';
  expect(Mood.floor(down)).toBeGreaterThan(Mood.floor(many));
  close.phase = 'over';
  expect(passes(mood, close, 5)).toBeCloseTo(0.1);
});
test('several kills at once excite less than several one after the other', () => {
  const at = (gap: number): number => { const mood = new Mood(); mood.react('roar'); passes(mood, fight(8), gap); mood.react('roar'); return passes(mood, fight(8), 0.6); };
  expect(at(0.1)).toBeLessThan(at(0.5));
});
test('the murmur steps back behind a cry and comes back', () => {
  const ducks = new Ducks();
  ducks.kill(10);
  expect(ducks.by(10.2)).toBeCloseTo(-3.2);
  expect(ducks.by(13)).toBeCloseTo(0);
  ducks.win(20); ducks.kill(20.1);
  expect(ducks.by(21)).toBeCloseTo(-5);
});
test('no cry like the last two, no accent like the last one, never more than two of them for one kill', () => {
  const cries = new Cries(all(), chances(7)), last: string[] = [], before = new Map<string, string>(), counts = [0, 0, 0, 0];
  for (let i = 0; i < 400; i++) {
    const { cry, accents } = cries.kill(i * 10, 5)!, take = cry!.clip.take;
    expect(last.slice(-2)).not.toContain(take);
    last.push(take);
    counts[accents.length]!++;
    for (const { clip, delay, pan } of accents) {
      const kind = clip.take.slice(0, -1);
      expect(before.get(kind)).not.toBe(clip.take);
      before.set(kind, clip.take);
      expect(delay).toBeGreaterThan(0.03);
      expect(Math.abs(pan)).toBeLessThanOrEqual(0.6);
    }
    const [a, b] = accents.filter((s) => !s.clip.take.startsWith('drum'));
    if (a && b) expect(a.pan * b.pan).toBeLessThan(0);
  }
  expect(counts[3]).toBe(0);
  expect(Math.min(counts[0]!, counts[1]!, counts[2]!)).toBeGreaterThan(20);
});
test('several at once are one cry, and the end does not bring what the last kill has brought', () => {
  const cries = new Cries(all(), chances(3)), kind = (s: Shot): string => s.clip.take.slice(0, -1);
  for (let i = 0; i < 50; i++) {
    const kill = cries.kill(i * 10, 2)!;
    expect(cries.kill(i * 10 + 0.1, 2)).toBeNull();
    const win = cries.win(i * 10 + 0.1);
    expect(win.cry).not.toBeNull();
    expect(win.accents.map(kind).filter((k) => kill.accents.map(kind).includes(k))).toEqual([]);
  }
});
test('nothing chosen is nothing heard, and a single accent is heard every time', () => {
  const files = all(), cries = new Cries(files, chances(1));
  files.chosen.killLayer = 'drum1';
  for (let i = 0; i < 9; i++) expect(cries.kill(i * 10, 5)!.accents.map((s) => s.clip.take)).toEqual(['drum1']);
  Object.assign(files.chosen, { killLayer: '', killCheer: '', winCheer: '' });
  expect(cries.kill(200, 5)).toEqual({ cry: null, accents: [] });
  expect(cries.win(201)).toEqual({ cry: null, accents: [] });
});

/** What an AudioContext is asked for, and nothing else */
function pretended() {
  interface Source { buffer: AudioBuffer; loop?: boolean; loopEnd?: number; at: number; offset: number; stopped?: number; rate: { value: number }; level: { value: number } }
  const sources: Source[] = [], ctx = { currentTime: 0 };
  const node = (more: object): object => { const n = { connect: (to: object) => { Object.assign(n, { to }); return to; }, disconnect() {}, ...more }; return n; };
  const param = (value: number): object => { const p = { value, setTargetAtTime(to: number) { p.value = to; } }; return p; };
  Object.assign(ctx, {
    createGain: () => node({ gain: param(1) }), createStereoPanner: () => node({ pan: param(0) }),
    createBufferSource: () => { const s = node({ playbackRate: param(1), start(at: number, offset: number) { sources.push(Object.assign(s, { at, offset }) as unknown as Source); }, stop(at: number) { Object.assign(s, { stopped: at }); } }); return s; },
  });
  const loud = (s: Source): number => (s as unknown as { to: { gain: { value: number } } }).to.gain.value;
  return { ctx: ctx as unknown as BaseAudioContext & { currentTime: number }, sources, loud };
}
test('two pairs run beside each other, halves of a pair together, and another choice is heard at once', () => {
  const files = all(), { ctx, sources, loud } = pretended(), mood = new Mood(), audience = new Audience(ctx, {} as AudioNode, files, mood), bed = (take: string) => files.all('crowdBed').filter((c) => c.take === take);
  const playing = (take: string) => bed(take).map((c) => sources.find((s) => s.buffer === c.buffer && !s.stopped));
  audience.update();
  expect(sources).toHaveLength(4);
  for (const take of ['1', '2']) expect(playing(take)[0]!.offset).toBe(playing(take)[1]!.offset);
  // Calm at first, and with two left mostly the other half
  expect(loud(playing('1')[0]!)).toBeGreaterThan(0.1);
  expect(loud(playing('1')[1]!)).toBeCloseTo(0);
  for (let i = 0; i < 300; i++) { ctx.currentTime += 1 / 60; mood.next(fight(8, 6), 1 / 60); audience.update(); }
  expect(loud(playing('1')[1]!)).toBeGreaterThan(loud(playing('1')[0]!));
  files.chosen.crowdBed = '2';
  audience.update();
  expect(playing('1')).toEqual([undefined, undefined]);
  expect(sources).toHaveLength(4);
  files.chosen.crowdBed = '';
  audience.update();
  expect(sources.every((s) => s.stopped)).toBe(true);
});
test('eight kills in one second are a few cries and no noise, and the end is there until the next round', () => {
  const files = all(), { ctx, sources } = pretended(), mood = new Mood(), audience = new Audience(ctx, {} as AudioNode, files, mood), of = (slot: 'killCheer' | 'winCheer') => sources.filter((s) => files.all(slot).some((c) => c.buffer === s.buffer));
  for (let i = 0; i < 8; i++) { ctx.currentTime = 1 + i / 8; audience.react('roar', fight(8, i)); }
  expect(of('killCheer')).toHaveLength(3);
  audience.react('cheer', fight(8, 7));
  expect(of('winCheer')).toHaveLength(1);
  expect(of('winCheer')[0]!.at - ctx.currentTime).toBeLessThan(0.1);
  expect(of('winCheer')[0]!.stopped).toBeUndefined();
  // Whoever is seen cheers for as long as that is heard
  expect(mood.cheering).toBeGreaterThan(2);
});
