/** Who has a place in a room, whom it believes, and what it keeps of them. Without a network and without a clock. */
import { expect, test } from 'vitest';
import { Client } from '../../../src/net/client';
import { read, sumOf, write } from '../../../src/net/copy';
import { MOST_PEOPLE, toServer, type ToDevice, type ToServer, type Wish } from '../../../src/net/messages';
import { Room, type Device } from '../../../src/net/room';
import { createStage, NOTHING, tick } from '../../../src/net/stage';

const WISH: Wish = { goal: { kind: 'first', rounds: 50 }, arenas: ['sands'], fill: 4, grade: 'easy' }, ROLL = 16;
function room() {
  const r = new Room({ version: 'x', seed: () => 7, fill: (people, count) => [...people, ...Array.from({ length: count }, (_, i) => ({ id: `bot-${i}`, name: 'Bot', color: '#000000', bot: true }))], color: () => '#123456' });
  const steps = (many: number): void => { for (let i = 0; i < many; i++) r.step(); };
  const device = () => {
    const got: ToDevice[] = [], me: Device = { send: (m) => { got.push(m); } };
    return {
      got, me,
      say: (m: ToServer) => r.receive(me, m),
      hi: (ids: string[], { key = 'k', revision = 1, people = ids } = {}) => r.receive(me, { t: 'hi', version: 'x', room: 'r', seats: ids.map((id) => ({ id, key: `${key}-${id}`, name: id, color: '#d8372f' })), group: { revision, people } }),
      no: () => got.flatMap((m) => (m.t === 'no' ? [m.why] : [])).join(),
      in: (...inputs: number[]) => r.receive(me, { t: 'in', at: r.stage.tick + 1, inputs: [inputs] }),
    };
  };
  const people = (): string[] => { const d = device(); d.hi([]); r.step(); r.close(d.me); const last = d.got.find((m) => m.t === 'room'); return last?.t === 'room' ? last.people.map((p) => p.id) : []; };
  return { r, steps, device, people };
}

test('nothing stays in the stage of those who have left', () => {
  const { r, steps, device } = room(), a = device(), b = device();
  a.hi(['a']); b.hi(['b0']);
  steps(1);
  a.say({ t: 'go', wish: { ...WISH, fill: 0 } });
  steps(2);
  for (let i = 1; i < 50; i++) { b.hi([`b${i}`]); b.in(NOTHING + ROLL); steps(3); }
  r.close(b.me);
  steps(11 * 60);
  const { inputs, away, brains } = r.stage, there = new Set([...r.stage.people, ...r.stage.inRound].map((p) => p.id));
  expect(there.size).toBeLessThan(5);
  expect([...Object.keys(inputs), ...away, ...Object.keys(brains)].filter((id) => !there.has(id))).toEqual([]);
  // The last one is away, and a bot plays for them
  expect(away).toContain('b49');
  // Not more people than ever come in one evening
  const c = device();
  for (let i = 0; i < 80 && !c.no(); i++) { c.hi([`c${i}`]); steps(1); }
  expect(c.no()).toBe('full');
});

test('somebody who was away before the match begins is played by a bot, and is back with the first input', () => {
  const { r, steps, device } = room(), a = device(), b = device();
  a.hi(['a']); b.hi(['b']);
  steps(11 * 60);
  a.say({ t: 'go', wish: WISH });
  steps(3);
  expect(r.stage.away.sort()).toEqual(['a', 'b']);
  a.in(NOTHING);
  steps(2);
  expect(r.stage.away).toEqual(['b']);
});

test('only people who do something hold up a new version, and one of them is enough', () => {
  const { r, steps, device } = room(), a = device(), b = device();
  a.hi(['a']); b.hi(['b']);
  a.say({ t: 'go', wish: WISH });
  const minute = (pressed?: number): void => { for (let i = 0; i < 62; i++) { a.in(i === 30 && pressed ? NOTHING + pressed : NOTHING); b.in(NOTHING); steps(60); } };
  steps(2);
  expect(r.playing).toBe(1);
  minute(ROLL);
  expect(r.playing).toBe(1);
  minute();
  expect([r.playing, !!r.stage.match!.winner]).toEqual([0, false]);
  b.in(NOTHING + ROLL);
  steps(1);
  expect(r.playing).toBe(1);
  r.close(b.me);
  expect(r.playing).toBe(0);
});

test('everybody hears of changes once in a tick, and only a few devices may watch', () => {
  const { r, steps, device } = room(), a = device();
  a.hi(['a']);
  steps(1);
  a.got.length = 0;
  for (let i = 0; i < 20; i++) a.hi(['a', 'b'].slice(0, 1 + (i % 2)));
  steps(1);
  expect(a.got.filter((m) => m.t === 'room')).toHaveLength(1);
  const watching = Array.from({ length: 10 }, () => { const d = device(); d.hi([]); return d; });
  expect(watching.map((d) => d.no())).toEqual([...Array<string>(8).fill(''), 'full', 'full']);
  // Nobody becomes one more by standing up again
  const last = device();
  last.hi(['c']);
  last.hi([]);
  expect([last.no(), r.has(last.me)]).toEqual(['full', false]);
});

test('the same seat twice is not ours, and a room never has too many (#29)', () => {
  const seat = { id: 'a', key: 'k', name: 'a', color: '#d8372f' }, hi = (seats: object[]): string => JSON.stringify({ t: 'hi', version: 'x', room: 'r', seats, group: { revision: 1, people: [] } });
  expect(toServer(hi([seat, { ...seat, id: 'b' }]), [])).not.toBeNull();
  expect(toServer(hi([seat, seat]), [])).toBeNull();
  for (const id of ['constructor', 'toString', '__proto__', 'bot-1']) expect(toServer(hi([{ ...seat, id }]), [])).toBeNull();
  const { device, people } = room(), a = device(), b = device();
  a.hi(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  b.hi(['h', 'i']);
  expect([b.no(), people().length]).toEqual(['full', 7]);
  b.hi(['h']);
  expect(people()).toHaveLength(MOST_PEOPLE);
});

test('whoever has left does not come back with an older list, but with the next one (#31)', () => {
  const { device, people } = room(), a = device(), b = device();
  a.hi(['a'], { revision: 7 });
  b.hi(['b'], { revision: 6, people: ['a', 'b'] });
  expect([people(), b.no()]).toEqual([['a'], '']);
  b.hi(['b'], { revision: 8, people: ['a', 'b'] });
  expect(people()).toEqual(['a', 'b']);
});

test('an id belongs to its first key, and a list only counts from somebody who is in the one before (#30)', () => {
  const { r, steps, device, people } = room(), a = device(), b = device(), x = device();
  a.hi(['a'], { revision: 5, people: ['a', 'b'] }); b.hi(['b'], { revision: 5, people: ['a', 'b'] });
  x.hi(['a'], { key: 'wrong', revision: 9, people: ['a'] });
  expect([x.no(), people()]).toEqual(['taken', ['a', 'b']]);
  x.hi([], { revision: Number.MAX_SAFE_INTEGER, people: [] });
  x.hi(['x'], { revision: Number.MAX_SAFE_INTEGER, people: ['x'] });
  x.hi(['x'], { revision: Number.MAX_SAFE_INTEGER, people: ['x'] });
  expect(people()).toEqual(['a', 'b', 'x']);
  // The lobby knows better
  a.hi(['a'], { revision: 6, people: ['a'] });
  expect(people()).toEqual(['a']);
  // Also when nobody has the place any more
  r.close(a.me);
  steps(121 * 60);
  expect(people()).toEqual([]);
  x.hi(['a'], { key: 'wrong', revision: 7 });
  expect(x.no()).toBe('taken,taken');
  // All of the old list have gone: the next ones bring their own
  const c = device();
  c.hi(['c', 'd'], { revision: 8 });
  c.hi(['c'], { revision: 9 });
  expect(people()).toEqual(['c']);
});

test('a second page of the same people takes the place, the first one is told and can have it back (#33)', () => {
  const { r, steps, device, people } = room(), a = device(), other = device();
  a.hi(['a']);
  a.say({ t: 'go', wish: WISH });
  steps(2);
  other.hi(['a']);
  expect([a.no(), r.has(a.me), other.no()]).toEqual(['moved', false, '']);
  other.in(NOTHING + ROLL);
  a.in(NOTHING);
  steps(1);
  expect(r.stage.inputs['a']).toBe(NOTHING + ROLL);
  a.hi(['a']);
  expect([a.no(), r.has(a.me), other.no(), r.has(other.me)]).toEqual(['moved', true, 'moved', false]);
  expect(people()).toEqual(['a']);
  // Of two at a device only one has moved: the inputs of the other still count for them
  const two = device(), third = device();
  two.hi(['b', 'c']);
  steps(2);
  third.hi(['b']);
  expect(two.no()).toBe('');
  two.in(NOTHING + 1, NOTHING + 2);
  third.in(NOTHING + 4);
  steps(1);
  expect([r.stage.inputs['b'], r.stage.inputs['c']]).toEqual([NOTHING + 4, NOTHING + 2]);
});

test('somebody called -0 keeps their name on every device (#32)', () => {
  const stage = createStage(), names = ['-0', '\u0001', '\u0001-0', '0'], people = names.map((name, i) => ({ id: i ? `p${i}` : '-0', name, color: '#000000', bot: false }));
  tick(stage, { acts: [{ t: 'start', match: { goal: { kind: 'first', rounds: 9 }, arenas: ['sands'], seed: 4 }, people, grade: 'hard' }], inputs: { '-0': NOTHING + ROLL } });
  stage.world!.fighters[0]!.vx = -0;
  const other = read(write(stage));
  expect(other.people.map((p) => p.name)).toEqual(names);
  expect(Object.is(other.world!.fighters[0]!.vx, -0)).toBe(true);
  for (let i = 0; i < 300; i++) { tick(stage, {}); tick(other, {}); }
  expect(sumOf(other)).toBe(sumOf(stage));
  const client = new Client(() => undefined);
  client.receive({ t: 'whole', stage: write(stage) });
  expect(client.sure.people[0]!.name).toBe('-0');
});
