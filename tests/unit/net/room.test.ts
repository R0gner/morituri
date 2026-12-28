/** Who has a place in a room, whom it believes, and what it keeps of them. Without a network and without a clock. */
import { expect, test } from 'vitest';
import { Client } from '../../../src/net/client';
import { read, sumOf, write } from '../../../src/net/copy';
import { Joined, MOST_PEOPLE, parts, toServer, type ToDevice, type ToServer, type Wish } from '../../../src/net/messages';
import { Room } from '../../../src/net/room';
import type { Person } from '../../../src/sim';
import { createStage, NOTHING, tick } from '../../../src/net/stage';

const WISH: Wish = { goal: { kind: 'first', rounds: 50 }, arenas: ['sands'], fill: 4, grade: 'easy' }, ROLL = 16;
function room() {
  const to = new Map<number, (text: string) => void>(), options = { seed: () => 7, fill: (people: readonly Person[], count: number) => [...people, ...Array.from({ length: count }, (_, i) => ({ id: `bot-${i}`, name: 'Bot', color: '#000000', bot: true }))], color: () => '#123456' };
  const out = { send: (place: number, data: string | Uint8Array) => to.get(place)?.(String(data)), backlog: () => 0 }, r = new Room(out, options);
  const steps = (many: number): void => { for (let i = 0; i < many; i++) r.tick(); };
  /** As if somebody else went on with it */
  const other = (state = r.save()): Room => { const o = new Room(out, options); o.load(state); return o; };
  let count = 0;
  const device = () => {
    const got: ToDevice[] = [], place = ++count, joined = new Joined();
    to.set(place, (text) => { const m = joined.add(text); if (m) got.push(m); });
    r.join(place);
    r.here(place);
    return {
      got, place,
      say: (m: ToServer) => r.message(place, JSON.stringify(m)),
      hi: (ids: string[], { key = 'k', revision = 1, people = ids } = {}) => r.message(place, JSON.stringify({ t: 'hi', seats: ids.map((id) => ({ id, key: `${key}-${id}`, name: id, color: '#d8372f' })), group: { revision, people } })),
      no: () => got.flatMap((m) => (m.t === 'no' ? [m.why] : [])).join(),
      in: (...inputs: number[]) => r.message(place, JSON.stringify({ t: 'in', at: r.stage.tick + 1, inputs: [inputs] })),
      inside: () => got.filter((m) => m.t === 'no' || m.t === 'whole').pop()?.t === 'whole',
    };
  };
  const people = (): string[] => { const d = device(); d.hi([]); r.tick(); r.leave(d.place); const last = d.got.find((m) => m.t === 'room'); return last?.t === 'room' ? last.people.map((p) => p.id) : []; };
  return { r, steps, device, people, other };
}

test('nothing stays in the stage of those who have left', () => {
  const { r, steps, device } = room(), a = device(), b = device();
  a.hi(['a']); b.hi(['b0']);
  steps(1);
  a.say({ t: 'go', wish: { ...WISH, fill: 0 } });
  steps(2);
  for (let i = 1; i < 50; i++) { b.hi([`b${i}`]); b.in(NOTHING + ROLL); steps(3); }
  r.away(b.place);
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
  expect(r.players).toBe(1);
  minute(ROLL);
  expect(r.players).toBe(1);
  minute();
  expect([r.players, !!r.stage.match!.winner]).toEqual([0, false]);
  b.in(NOTHING + ROLL);
  steps(1);
  expect(r.players).toBe(1);
  r.away(b.place);
  expect(r.players).toBe(0);
});

test('everybody hears of changes once in a tick, and only a few devices may watch', () => {
  const { steps, device } = room(), a = device();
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
  expect([last.no(), last.inside()]).toEqual(['full', false]);
});

test('the same seat twice is not ours, and a room never has too many (#29)', () => {
  const seat = { id: 'a', key: 'k', name: 'a', color: '#d8372f' }, hi = (seats: object[]): string => JSON.stringify({ t: 'hi', seats, group: { revision: 1, people: [] } });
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
  const { r, device, people } = room(), a = device(), b = device(), x = device();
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
  r.away(a.place);
  r.leave(a.place);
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
  expect([a.no(), a.inside(), other.no()]).toEqual(['moved', false, '']);
  other.in(NOTHING + ROLL);
  a.in(NOTHING);
  steps(1);
  expect(r.stage.inputs['a']).toBe(NOTHING + ROLL);
  a.hi(['a']);
  steps(1);
  expect([a.no(), a.inside(), other.no(), other.inside()]).toEqual(['moved', true, 'moved', false]);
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

test('without a lobby nobody speaks for others, names are cleaned, and a room in which nobody does anything is closed', () => {
  const { r, steps, device } = room(), a = device(), b = device(), seat = (id: string, name = id) => ({ id, key: `k${id}`, name, color: '#d8372f' });
  a.say({ t: 'hi', seats: [seat('a', '  Ada\u200b\n')] }); b.say({ t: 'hi', seats: [seat('b')] });
  steps(1);
  expect(a.got.filter((m) => m.t === 'room').pop()).toMatchObject({ people: [{ name: 'Ada', here: true }, { name: 'b' }] });
  // Nobody makes a visit of it
  b.hi(['x'], { revision: 9 });
  b.say({ t: 'hi', seats: [seat('c', '\u200b')] });
  steps(1);
  expect(a.got.filter((m) => m.t === 'room').pop()).toMatchObject({ people: [{ name: 'Ada' }, { name: 'b' }] });
  const c = device();
  c.say({ t: 'hi', seats: Array.from({ length: 7 }, (_, i) => seat(`c${i}`)) });
  expect(c.no()).toBe('crowded');
  steps(20 * 3600);
  a.say({ t: 'here' });
  steps(29 * 3600);
  expect([a.no(), b.no()]).toEqual(['', '']);
  steps(2 * 3600);
  expect([a.no(), b.no(), r.playing]).toEqual(['closed', 'closed', false]);
}, 20_000);

test('it goes on somewhere else as it was, with everybody in their place', () => {
  const { r, steps, device, other } = room(), a = device(), b = device();
  a.hi(['a', 'c']); b.hi(['b']);
  a.say({ t: 'go', wish: WISH });
  for (let i = 0; i < 400; i++) { a.in(NOTHING + (i % 40 < 5 ? 1 : 0), NOTHING); b.in(NOTHING + (i % 50 < 5 ? 2 : 0)); steps(1); }
  const o = other();
  expect([sumOf(o.stage), o.players, o.quiet]).toEqual([sumOf(r.stage), 0, false]);
  expect(new TextDecoder().decode(o.save())).toBe(new TextDecoder().decode(o.save()));
  // Nobody has said anything there yet, so it does not wait for anybody
  for (let i = 0; i < 100; i++) { r.tick(); o.tick(); }
  expect(sumOf(o.stage)).toBe(sumOf(r.stage));
  // The key still counts
  const x = device();
  o.join(x.place);
  o.message(x.place, JSON.stringify({ t: 'hi', seats: [{ id: 'a', key: 'wrong', name: 'a', color: '#d8372f' }], group: { revision: 2, people: ['a'] } }));
  expect(x.no()).toBe('taken');
});

test('what somebody has seen has happened, also if the one who goes on does not know it yet', () => {
  const { r, steps, device, other } = room(), a = device(), b = device(), client = new Client(() => undefined);
  a.hi(['a']); b.hi(['b']);
  steps(1);
  client.sits(['a']);
  let read = 0;
  const hears = (): void => { for (; read < a.got.length; read++) client.receive(a.got[read]!); };
  hears();
  a.say({ t: 'go', wish: WISH });
  steps(200);
  const state = r.save();
  for (let i = 0; i < 25; i++) { b.in(NOTHING + (i > 10 ? ROLL : 0)); steps(1); }
  hears();
  const { tick } = client.sure, said: ToServer[] = [];
  expect(tick).toBe(r.stage.tick);
  const o = other(state);
  expect(o.stage.tick).toBe(tick - 25);
  (client as unknown as { send(m: ToServer): void }).send = (m) => { said.push(m); };
  o.here(a.place); o.here(b.place);
  hears();
  expect(said.map((m) => m.t)).toEqual(['have']);
  o.message(a.place, JSON.stringify(said[0]));
  // It waits for the other one, but not for ever
  o.tick();
  expect(o.stage.tick).toBe(tick - 25);
  for (let i = 0; i < 40 && o.stage.tick < tick; i++) o.tick();
  expect(o.stage.tick).toBeGreaterThanOrEqual(tick);
  hears();
  expect([client.sure.tick, sumOf(client.sure)]).toEqual([o.stage.tick, sumOf(o.stage)]);
});

test('whoever is heard too late, and has seen something else, gets the whole stage at once', () => {
  const { r, steps, device, other } = room(), a = device(), b = device();
  a.hi(['a']); b.hi(['b']);
  steps(1);
  a.say({ t: 'go', wish: WISH });
  steps(200);
  const state = r.save(), from = r.stage.tick;
  for (let i = 0; i < 20; i++) { b.in(NOTHING + (i > 5 ? ROLL : 0)); steps(1); }
  const orders = a.got.flatMap((m) => (m.t === 'order' && m.tick > from ? [{ ...(m.inputs && { inputs: m.inputs }), ...(m.acts && { acts: m.acts }) }] : [])), o = other(state);
  o.here(a.place);
  for (let i = 0; i < 80; i++) o.tick();
  expect(o.stage.tick).toBeGreaterThan(from + 20);
  const say = (tick: number, all: typeof orders): string => { a.got.length = 0; o.message(a.place, JSON.stringify({ t: 'have', tick, orders: all, at: 0, inputs: [] })); o.tick(); return a.got.filter((m) => m.t === 'orders' || m.t === 'whole').map((m) => m.t).join(); };
  expect(say(from + 20, orders)).toBe('whole');
  // The same way as here
  expect(say(from, [])).toBe('orders');
});

test('a state that makes no sense is refused', () => {
  const { r, steps, device, other } = room(), a = device();
  a.hi(['a']);
  a.say({ t: 'go', wish: WISH });
  steps(100);
  const [stage, rest] = new TextDecoder().decode(r.save()).split('\n') as [string, string], put = (change: (stage: Record<string, never>, rest: Record<string, never>) => void) => (): Room => {
    const s = JSON.parse(stage) as Record<string, never>, o = JSON.parse(rest) as Record<string, never>;
    change(s, o);
    return other(new TextEncoder().encode(`${JSON.stringify(s)}\n${JSON.stringify(o)}`));
  };
  expect(put(() => undefined)).not.toThrow();
  const wrong: ((s: any, o: any) => void)[] = [
    (s) => { s.rest = 1e9; }, (s) => { s.rest = null; }, (s) => { s.tick = -1; }, (s) => { s.world = null; }, (s) => { s.arena = 'moon'; }, (s) => { s.world.fighters.pop(); }, (s) => { s.world.fighters[0].id = 3; }, (s) => { s.world.fighters[0].x = '1'; s.world.fighters[0].holds = 5; },
    (s) => { s.people[0].color = 'red;'; }, (s) => { s.inputs.a = -1; }, (s) => { s.match.options.arenas = ['moon']; }, (s) => { s.world.things = Array(1000).fill(1); },
    (_, o) => { o.places[0].seat.id = 'bot-1'; }, (_, o) => { o.places[0].device = 99; }, (_, o) => { o.devices = {}; }, (_, o) => { o.acts = [{ t: 'kick' }]; }, (_, o) => { o.past = [{ inputs: { a: 'x' } }]; }, (_, o) => { o.idle = -1; },
  ];
  wrong.forEach((change, i) => expect(put(change), `${i}`).toThrow());
  for (const text of ['', '{}', '{}\n{}', 'null\nnull', stage]) expect(() => other(new TextEncoder().encode(text)), text.slice(0, 20)).toThrow();
});

test('a long message comes in parts, and names with long letters fit', () => {
  const stage = `"${'\u{1f600}\u20ac'.repeat(9000)}`, all = parts({ t: 'whole', stage }), joined = new Joined();
  expect(all.length).toBeGreaterThan(1);
  for (const one of all) expect(new TextEncoder().encode(one).length).toBeLessThanOrEqual(16_384);
  const through = (one: string): string => new TextDecoder().decode(new TextEncoder().encode(one));
  expect(all.map((one) => joined.add(through(one))).pop()).toEqual({ t: 'whole', stage });
});
