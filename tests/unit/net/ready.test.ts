/** Who is ready where everybody chooses: whom the others wait for, and that a room knows it, keeps it and takes it back. Without a network and without a clock. */
import { expect, test } from 'vitest';
import { toServer, type Seat, type ToDevice, type ToServer, type Wish } from '../../../src/net/messages';
import { leaderOf, missingOf, type Chooser } from '../../../src/net/ready';
import { Room } from '../../../src/net/room';

const WISH: Wish = { goal: { kind: 'first', rounds: 5 }, arenas: ['sands'], fill: 2, grade: 'easy' };
const who = (id: string, ready = false, here = true): Chooser => ({ id, ready, here });
const seat = (id: string, more: Partial<Seat> = {}): Seat => ({ id, key: `k${id}`, name: id, color: id === 'a' ? '#d8402f' : '#2f6fd8', ...more });

function room() {
  const got = new Map<number, ToDevice[]>(), out = { send: (place: number, data: string | Uint8Array) => { got.get(place)?.push(JSON.parse(String(data)) as ToDevice); }, backlog: () => 0 };
  const options = { seed: () => 7, fill: (people: readonly Chooser[]) => people as never, color: () => '#123456' }, r = new Room(out, options as never);
  const device = (place: number) => { got.set(place, []); r.join(place); r.here(place); return (m: ToServer) => r.message(place, JSON.stringify(m)); };
  const said = (place: number): Record<string, unknown> => { r.tick(); const last = got.get(place)!.filter((m) => m.t === 'room').pop(); return Object.fromEntries(last?.t === 'room' ? last.people.map((p) => [p.id, p.ready ? 'ready' : p.gone ? 'gone' : 'chooses']) : []); };
  return { r, device, said, options, out };
}

test('whoever is alone waits for nobody, and nobody waits for somebody who is gone', () => {
  expect(missingOf([who('a')])).toEqual([]);
  expect(missingOf([who('a', true), who('b'), who('c', false, false)])).toEqual(['b']);
  expect(missingOf([who('a', true), who('b', true)])).toEqual([]);
  expect([leaderOf([who('a', false, false), who('b')]), leaderOf([who('a', false, false)]), leaderOf([])]).toEqual(['b', 'a', null]);
});

test('everybody hears who is ready and who is gone, and nothing else can be said that way', () => {
  const { device, said } = room(), a = device(1), b = device(2);
  a({ t: 'hi', seats: [seat('a', { ready: true })] }); b({ t: 'hi', seats: [seat('b', { gone: true })] });
  expect(said(1)).toEqual({ a: 'ready', b: 'gone' });
  a({ t: 'hi', seats: [seat('a')] });
  expect(said(2)).toEqual({ a: 'chooses', b: 'gone' });
  expect(toServer(JSON.stringify({ t: 'hi', seats: [{ ...seat('a'), ready: 'yes', gone: 1 }] }), [])).toEqual({ t: 'hi', seats: [seat('a')] });
});

test('"all" begins only if everybody is ready, whoever goes ahead without waiting leaves it out, and after that nobody is ready', () => {
  const { r, device, said } = room(), a = device(1), b = device(2), begun = (): boolean => { r.tick(); return !!r.stage.match; };
  a({ t: 'hi', seats: [seat('a', { ready: true })] }); b({ t: 'hi', seats: [seat('b')] });
  a({ t: 'go', wish: { ...WISH, all: true } });
  expect(begun()).toBe(false);
  // Nobody waits for a device that is gone
  r.away(2);
  a({ t: 'go', wish: { ...WISH, all: true } });
  expect(begun()).toBe(true);
  expect(said(1)).toEqual({ a: 'chooses', b: 'chooses' });

  const other = room(), c = other.device(1), d = other.device(2);
  c({ t: 'hi', seats: [seat('a', { ready: true })] }); d({ t: 'hi', seats: [seat('b')] });
  c({ t: 'go', wish: WISH });
  other.r.tick();
  expect(other.r.stage.match).not.toBeNull();
});

test('a room that goes on somewhere else still knows who is ready, and being ready keeps none open', () => {
  const { r, device, said, options, out } = room(), a = device(1), b = device(2);
  a({ t: 'hi', seats: [seat('a', { ready: true })] }); b({ t: 'hi', seats: [seat('b')] });
  said(1);
  const other = new Room(out, options as never);
  other.load(r.save());
  expect((other as unknown as { places: { seat: Seat }[] }).places.map((p) => [p.seat.id, p.seat.ready])).toEqual([['a', true], ['b', undefined]]);
  const before = r.idle;
  for (let i = 0; i < 20; i++) { a({ t: 'hi', seats: [seat('a', i % 2 ? { ready: true } : {})] }); r.tick(); }
  expect([r.idle, r.playing]).toEqual([before + 20, false]);
});
