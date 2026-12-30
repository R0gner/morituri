/** What the music does with a fight, and what the composer writes. How it sounds is measured in tests/e2e/music.spec.ts. */
import { describe, expect, test } from 'vitest';
import { numbers, type Frame, type GameEvent } from '../../../src/sim';
import { credits } from '../../../src/music/credits';
import { Deck, type Going, type Player } from '../../../src/music/deck';
import { DUEL, Follow, SILENCE, type Mood } from '../../../src/music/mood';
import { INSTRUMENTS } from '../../../src/music/own/instruments';
import { Composer, STEPS, VICTORY, type Note } from '../../../src/music/own/score';
import { filesIn, read } from '../../files';

const frame = (phase: 'rise' | 'fight' | 'over', { people = 4, time = 1, events = [] as string[], seconds = 0.1 } = {}): Frame => ({
  world: { phase, time, fighters: Array.from({ length: people }) }, slow: phase === 'over' ? 0.12 : 1, seconds,
  events: events.map((type) => ({ type, x: 0, y: 0 }) as unknown as GameEvent), before: { step: 0, fighters: [], things: new Map() }, blend: 1,
}) as unknown as Frame;

describe('following the fight', () => {
  test('a round: calm, fight, two left, silence, and quietly on into the next one', () => {
    const f = new Follow();
    f.begin();
    expect(f.next(frame('rise'), 'fight')).toBe('calm');
    expect(f.next(frame('fight'), 'fight')).toBe('fight');
    expect(f.next(frame('fight', { events: ['step', 'twoLeft'] }), 'fight')).toBe('last');
    expect(f.next(frame('fight'), 'fight')).toBe('last');
    expect(f.next(frame('over'), 'fight')).toBe('silent');
    expect(f.next(frame('over', { seconds: SILENCE }), 'fight')).toBe('calm');
    f.begin();
    expect(f.next(frame('fight'), 'fight')).toBe('fight');
  });
  test('the match is won', () => {
    const f = new Follow();
    f.begin();
    f.next(frame('over'), 'fight');
    expect(f.next(frame('over'), 'end')).toBe('victory');
  });
  test('nothing comes back before it is known whether the match is won, also when time gets faster again before that', () => {
    const f = new Follow();
    f.begin();
    for (let at = 0; at < numbers.LAST_KILL.time; at += 0.1) expect(f.next({ ...frame('over'), slow: at < 1 ? 0.12 : 0.55 }, 'fight')).toBe('silent');
    expect(f.next(frame('over'), 'end')).toBe('victory');
  });
  test('what happens behind the menu does not concern it', () => {
    const f = new Follow();
    expect(f.next(frame('over', { events: ['twoLeft'] }), 'menu')).toBe('menu');
  });
  test('a duel does not begin at the top', () => {
    const f = new Follow();
    f.begin();
    expect(f.next(frame('fight', { people: 2 }), 'fight')).toBe('fight');
    expect(f.next(frame('fight', { people: 2, time: DUEL + 1 }), 'fight')).toBe('last');
  });
  test('the silence hides the way back to calm, and the same mood is told only once', () => {
    const told: string[] = [];
    const param = { value: 0, setTargetAtTime: () => param, cancelScheduledValues: () => param };
    const player: Player = { load: async () => undefined, set: (m) => told.push(m), victory: () => told.push('victory'), advance: () => undefined, stop: () => undefined };
    const deck = new Deck({ currentTime: 0 } as BaseAudioContext, player, {} as AudioNode, { gain: param, connect: () => undefined } as unknown as GainNode);
    for (const mood of ['fight', 'fight', 'last', 'silent', 'silent', 'victory', 'menu'] as Mood[]) deck.set(mood, 0);
    expect(told).toEqual(['fight', 'last', 'calm', 'victory', 'menu']);
  });
});

const bars = (seed: number, mood: Going, count: number): Note[][] => { const c = new Composer(seed); return Array.from({ length: count }, () => c.bar(mood)); };
/** What a bar is made of, without how hard and how exactly */
const form = (notes: Note[]): string => notes.map((n) => `${n.voice}${n.pitch}@${Math.round(n.step)}`).sort().join(' ');

describe('the composer', () => {
  test('the same seed writes the same, another one something else', () => {
    expect(bars(3, 'fight', 40)).toEqual(bars(3, 'fight', 40));
    expect(bars(3, 'fight', 40)).not.toEqual(bars(4, 'fight', 40));
  });
  test.each(['menu', 'calm', 'fight', 'last'] as const)('%s: every note lies in its bar and can be played', (mood) => {
    for (const note of bars(1, mood, 300).flat()) {
      expect(note.step).toBeGreaterThanOrEqual(0);
      expect(note.step).toBeLessThan(STEPS);
      expect(note.gain).toBeGreaterThan(0);
      expect(note.gain).toBeLessThanOrEqual(1);
      expect(INSTRUMENTS[note.voice]).toBeDefined();
      // Further away an instrument sounds like another one
      expect(Math.min(...INSTRUMENTS[note.voice].pitches.map((p) => Math.abs(p - note.pitch)))).toBeLessThanOrEqual(4);
    }
  });
  test('it gets denser from the menu to the last two', () => {
    const [menu, calm, fight, last] = (['menu', 'calm', 'fight', 'last'] as const).map((m) => bars(2, m, 200).flat().length);
    expect(calm).toBeGreaterThan(menu!);
    expect(fight).toBeGreaterThan(calm! * 1.5);
    expect(last).toBeGreaterThan(fight! * 1.3);
  });
  test.each(['fight', 'last'] as const)('ten minutes of %s do not repeat themselves', (mood) => {
    for (let seed = 0; seed < 5; seed++) {
      const forms = bars(seed, mood, 250).map(form), phrases = forms.map((_, i) => forms.slice(i, i + 3).join(' | '));
      // A breath is one blow and what rings, they may be alike
      const full = forms.filter((f) => f.split(' ').length > 4);
      expect(new Set(full).size).toBeGreaterThan(full.length * 0.9);
      expect(new Set(phrases).size).toBe(phrases.length);
    }
  });
  test('the victory fits into its bars', () => {
    for (const note of VICTORY.notes) expect(note.step).toBeLessThan(VICTORY.bars * STEPS);
  });
});

test('every piece that is not ours stands in CREDITS.md', () => {
  const text = read('CREDITS.md');
  for (const { title, author, licenceUrl, url } of credits) {
    const line = text.split('\n').find((l) => l.includes(`"${title}"`));
    for (const part of [author, licenceUrl, url]) expect(line).toContain(part);
  }
  expect(filesIn('public/music', /./).filter((file) => !text.includes(file))).toEqual([]);
});
