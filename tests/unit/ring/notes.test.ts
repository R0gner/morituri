/** What a note is about, and that none gets lost on its way. */
import { expect, test, vi } from 'vitest';
import { HeardLog } from '../../../src/ring/heard';
import { readLab } from '../../../src/ring/listener';
import { memoryShelf, newId, Post, understood, type Note, type State } from '../../../src/ring/post';
import { eventText } from '../../../src/ring/told';
import type { GameEvent } from '../../../src/sim';

test('a deadly blow and the cry about it are one moment: the place in the list decides, and otherwise the last one', () => {
  let now = 10_000;
  const log = new HeardLog(() => now), says = (place: Parameters<HeardLog['meant']>[0]): string[] => log.meant(place).map(({ slot, take }) => slot + take);
  log.add('metalWood', 'H');
  now += 3000; log.add('blow', 'K');
  // The air and the hit are the same one
  now += 300; log.add('blow', 'K');
  now += 20; log.add('killCheer', '2'); log.add('killLayer', 'drum1');
  expect(says('blow')).toEqual(['blowK', 'killCheer2', 'metalWoodH']);
  expect(says('metalWood')).toEqual(['killCheer2', 'blowK', 'metalWoodH']);
  expect(says(null)[0]).toBe('killCheer2');
  const [blow] = log.meant('blow');
  expect(log.before(blow!, 5).map((h) => h.slot)).toEqual(['metalWood']);
  // Much later the blow is not that moment any more
  now += 2000; log.add('metalWood', 'A');
  expect(says('blow')[0]).toBe('metalWoodA');
});

test('events are told in a few words, and steps are not', () => {
  const at = { x: 1, y: 2 };
  expect(eventText({ ...at, type: 'hit', who: 2, by: 0, kind: 'sword', angle: 1, thrown: false, kills: true } as GameEvent)).toBe('hit player to round, sword, kills');
  expect(eventText({ ...at, type: 'clash', a: 0, b: 3 } as GameEvent)).toBe('clash player to large');
  expect(eventText({ ...at, type: 'step', who: 0 } as GameEvent)).toBeNull();
});

test('only an answer meant for this counts, and packs only come from the same page', () => {
  const origin = 'https://lab.example';
  expect(readLab({}, origin)).toBeNull();
  expect(readLab(null, origin)).toBeNull();
  expect(readLab({ lab: 1, packs: { fight: '/sounds/1/fight.ogg', ring: 'https://elsewhere.example/ring.ogg', other: '/x' } }, origin)).toEqual({ packs: { fight: `${origin}/sounds/1/fight.ogg` }, phone: false });
});

const last = <T>(all: readonly T[]): T => all[all.length - 1]!;
const note = (id = newId()): Note => ({ id, kind: 'thumb', mark: 'up' } as Note);
/** A line that answers with these, one after the other, and then always yes */
function line(...answers: (number | 'gone')[]) {
  const asked: string[] = [], states: State[] = [];
  const send = vi.fn(async (address: unknown) => { asked.push(String(address)); const next = answers.shift() ?? 200; if (next === 'gone') throw new Error('gone'); return new Response('{}', { status: next }); }) as unknown as typeof fetch;
  const shelf = memoryShelf(), post = new Post(shelf, (s) => states.push(s), send);
  return { asked, states, shelf, post };
}
test('what does not arrive stays and is sent again by itself, also the voice alone', async () => {
  vi.useFakeTimers();
  try {
    const { asked, states, shelf, post } = line('gone', 200, 503), one = note();
    await post.add(one, { type: 'audio/webm', data: new ArrayBuffer(4) });
    expect(last(states)).toEqual({ waiting: 1, trouble: 'line', arrived: false });
    await vi.advanceTimersByTimeAsync(2100);
    expect(asked.slice(1)).toEqual(['/api/notes', `/api/notes/${one.id}/voice`]);
    expect(await shelf.all()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(4100);
    expect(last(states)).toEqual({ waiting: 0, trouble: null, arrived: true });
    expect(await shelf.all()).toEqual([]);
  } finally { vi.useRealTimers(); }
});
test('one that is not wanted holds nobody up, and a full place or a lost password is said', async () => {
  const refused = line(400), full = line(507), stranger = line(401);
  await refused.post.add(note('a'));
  await refused.post.add(note('b'));
  expect(refused.asked).toHaveLength(2);
  expect(last(refused.states)).toEqual({ waiting: 1, trouble: 'refused', arrived: true });
  vi.useFakeTimers();
  try {
    await full.post.add(note());
    await stranger.post.add(note());
    expect([full, stranger].map((l) => last(l.states).trouble)).toEqual(['full', 'stranger']);
  } finally { vi.useRealTimers(); }
});

test('nothing understood is something else than not known yet', async () => {
  const asks = async (...states: object[]): Promise<string | null> => { vi.stubGlobal('fetch', async () => new Response(JSON.stringify(states.length > 1 ? states.shift() : states[0]))); try { return await understood('x', async () => {}); } finally { vi.unstubAllGlobals(); } };
  expect(await asks({ state: 'waiting' }, { state: 'text', text: ' Too much bass ' })).toBe('Too much bass');
  expect(await asks({ state: 'failed', text: '' })).toBe('');
  expect(await asks({ state: 'waiting' })).toBeNull();
});
