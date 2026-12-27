/** The server, with real sockets: who may come in, what happens to nonsense, and who counts as playing. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import { placeOf } from '../../server/address';
import { startServer, type Running } from '../../server/server';
import type { ToDevice, ToServer, Wish } from '../../src/net/messages';
import type { Room } from '../../src/net/room';
import { NOTHING } from '../../src/net/stage';

const PAGE = 'https://game.example';
let server: Running;
beforeEach(async () => { server = await startServer({ at: 0, build: 'b1', version: 'v1', origins: [PAGE], page: null }); });
afterEach(() => server.close());

const until = async (check: () => boolean): Promise<void> => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 10)); expect(check()).toBe(true); };
function device(origin = PAGE) {
  const got: ToDevice[] = [], ws = new WebSocket(`ws://localhost:${server.port}/ws`, { origin });
  const d = {
    got, ws, closed: false,
    people: (): string[] => { const last = got.filter((m) => m.t === 'room').pop(); return last?.t === 'room' ? last.people.map((p) => p.id) : []; },
    say: (message: ToServer | string) => ws.send(typeof message === 'string' ? message : JSON.stringify(message)),
    hi: (id: string, { key = 'k', version = 'v1', revision = 1, people = [id] } = {}) => d.say({ t: 'hi', version, room: 'r', seats: [{ id, key, name: id, color: '#d8372f' }], group: { revision, people } }),
  };
  ws.on('message', (data) => { got.push(JSON.parse(String(data)) as ToDevice); });
  ws.on('close', () => { d.closed = true; });
  ws.on('error', () => { d.closed = true; });
  return d;
}
const open = async () => { const d = device(); await until(() => d.ws.readyState === WebSocket.OPEN); return d; };
const health = async (): Promise<unknown> => (await fetch(`http://localhost:${server.port}/healthz`)).json();
const WISH: Wish = { goal: { kind: 'first', rounds: 3 }, arenas: ['sands'], fill: 4, grade: 'easy' };

test('a page from somewhere else does not come in', async () => {
  const d = device('https://other.example');
  await until(() => d.closed);
  expect(d.got).toEqual([]);
});

test.each([['no JSON', 'x'], ['an unknown message', '{"t":"kick"}'], ['an arena that is not there', JSON.stringify({ t: 'go', wish: { ...WISH, arenas: ['moon'] } })], ['far too long', `"${'x'.repeat(20_000)}"`]])('%s ends the line', async (_, text) => {
  const d = await open();
  d.hi('a');
  d.say(text);
  await until(() => d.closed);
  expect(await health()).toMatchObject({ playing: 0 });
});

test('a flood ends the line', async () => {
  const d = await open();
  d.hi('a');
  for (let i = 0; i < 1000; i++) d.say({ t: 'ping', n: i });
  await until(() => d.closed);
});

test('two in a match count as playing, until it is stopped or they are gone', async () => {
  const a = await open(), b = await open();
  a.hi('a'); b.hi('b');
  await until(() => a.people().length === 2);
  expect(await health()).toEqual({ ok: true, build: 'b1', playing: 0 });
  a.say({ t: 'go', wish: WISH });
  // Whoever has begun it is there, of the other one nobody has heard yet
  await until(() => server.rooms.playing === 1);
  b.say({ t: 'in', at: 1, inputs: [[NOTHING + 16]] });
  await until(() => server.rooms.playing === 2);
  b.ws.terminate();
  await until(() => server.rooms.playing === 1);
  a.say({ t: 'stop' });
  await until(() => server.rooms.playing === 0);
});

test('a place is only given back with its key, and other rules are told so', async () => {
  const a = await open(), other = await open(), old = await open();
  a.hi('a');
  await until(() => a.people().length === 1);
  other.hi('a', { key: 'wrong' });
  old.hi('b', { version: 'v0' });
  await until(() => other.got.length > 0 && old.got.length > 0);
  expect([other.got[0], old.got[0]]).toEqual([{ t: 'no', why: 'taken' }, { t: 'no', why: 'version' }]);
});

test('whoever is not in the newest list of the lobby has left, an older list changes nothing', async () => {
  const a = await open(), b = await open();
  a.hi('a', { revision: 2, people: ['a', 'b'] }); b.hi('b', { revision: 2, people: ['a', 'b'] });
  await until(() => a.people().length === 2);
  a.hi('a', { revision: 1, people: ['a'] });
  a.hi('a', { revision: 2, people: ['a', 'b'] });
  await new Promise((r) => setTimeout(r, 100));
  expect(a.people().sort()).toEqual(['a', 'b']);
  a.hi('a', { revision: 3, people: ['a'] });
  await until(() => a.people().join() === 'a');
});

test('a room that breaks takes no other one with it, whatever breaks it', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const a = await open(), b = await open(), c = await open();
  for (const [i, d] of [a, b, c].entries()) d.say({ t: 'hi', version: 'v1', room: `r${i}`, seats: [{ id: 'a', key: 'k', name: 'a', color: '#d8372f' }], group: { revision: 1, people: ['a'] } });
  await until(() => [a, b, c].every((d) => d.people().length === 1));
  const { rooms } = server.rooms as unknown as { rooms: Map<string, { room: Room }> }, broken = (): never => { throw new Error('broken'); };
  rooms.get('r0')!.room.step = broken;
  rooms.get('r1')!.room.receive = broken;
  b.say({ t: 'whole' });
  await until(() => [a, b].every((d) => d.got.some((m) => m.t === 'no' && m.why === 'broken')));
  const { length } = c.got;
  await until(() => c.got.length > length + 5);
  expect([server.rooms.count, log.mock.calls.length, c.closed]).toEqual([1, 2, false]);
  log.mockRestore();
});

test.each([['203.0.113.7', '203.0.113.7'], ['::ffff:203.0.113.7', '203.0.113.7'], ['2001:db8:1:2:aaaa::1', '2001:db8:1:2'], ['2001:DB8:1:2::9', '2001:db8:1:2'], ['2001:db8::1', '2001:db8:0:0'], ['192.168.1.4', null], ['172.18.0.1', null], ['172.32.0.1', '172.32.0.1'], ['fd00::1', null], ['nonsense', null], ['', null]])('the address %s counts as %s', (address, place) => {
  expect(placeOf(address)).toBe(place);
});

test('whoever changes seats all the time disturbs nobody, and what they said last counts', async () => {
  const a = await open(), b = await open();
  a.hi('a'); b.hi('b');
  await until(() => a.people().length === 2);
  const before = a.got.filter((m) => m.t === 'room').length;
  for (let i = 0; i < 200; i++) b.hi(`b${i}`);
  await until(() => a.people().includes('b199'));
  expect(a.people()).toEqual(['a', 'b199']);
  expect(a.got.filter((m) => m.t === 'room').length - before).toBeLessThan(12);
  expect(b.closed).toBe(false);
});
