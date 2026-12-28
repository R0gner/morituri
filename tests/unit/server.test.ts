/** The server, with real sockets and the sessions of couchgames-sdk/net: who may come in, and who counts as playing. What the SDK does by itself is tested there. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Session, type Into } from 'couchgames-sdk/net';
import { WebSocket } from 'ws';
import { startServer, type Running } from '../../server/server';
import { CODE_LENGTH, isCode, readCode } from '../../src/net/codes';
import { Joined, type ToDevice, type ToServer, type Wish } from '../../src/net/messages';
import type { Room } from '../../src/net/room';
import { NOTHING } from '../../src/net/stage';

const PAGE = 'https://game.example', VISIT = 'the-visit-of-a-lobby';
let server: Running, beats: NodeJS.Timeout[] = [];
beforeEach(async () => { server = await startServer({ at: 0, build: 'b1', version: 'v1', origins: [PAGE], page: null }); });
afterEach(async () => { beats.forEach(clearInterval); beats = []; await server.close(); });

const until = async (check: () => boolean): Promise<void> => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 10)); expect(check()).toBe(true); };
function device(into: Into, { origin = PAGE, build = 'v1' } = {}) {
  const got: ToDevice[] = [], joined = new Joined(), d = { got, ended: '', sockets: [] as WebSocket[], session: null as unknown as Session, people: (): string[] => { const last = got.filter((m) => m.t === 'room').pop(); return last?.t === 'room' ? last.people.map((p) => p.id) : []; },
    no: (): string => got.flatMap((m) => (m.t === 'no' ? [m.why] : [])).join(),
    say: (message: ToServer) => d.session.send(JSON.stringify(message)),
    sit: (id: string, { key = 'k', visit = true } = {}) => d.say({ t: 'hi', seats: [{ id, key, name: id, color: '#d8372f' }], ...(visit && { group: { revision: 1, people: [id] } }) }),
    end: () => { clearInterval(beat); d.sockets.pop()!.terminate(); } };
  d.session = new Session({ now: () => performance.now(), direct: null, server(events) {
    const ws = new WebSocket(`ws://localhost:${server.port}/ws`, { origin });
    d.sockets.push(ws);
    ws.on('open', () => events.open()).on('message', (data, binary) => events.message(binary ? new Uint8Array(data as Buffer) : String(data))).on('close', () => events.closed()).on('error', () => undefined);
    return { send: (data) => { if (ws.readyState === ws.OPEN) ws.send(data); }, close: () => ws.close(), backlog: 0 };
  } }, { build, into }, { message(data) { const m = joined.add(String(data)); if (m) got.push(m); }, ended(why) { d.ended = why; } });
  const beat = setInterval(() => d.session.turn(), 4);
  beats.push(beat);
  return d;
}
const health = async (): Promise<unknown> => (await fetch(`http://localhost:${server.port}/healthz`)).json(), playing = async (n: number): Promise<void> => { await vi.waitFor(async () => expect(await health()).toEqual({ ok: true, build: 'b1', playing: n }), 4000); };
const WISH: Wish = { goal: { kind: 'first', rounds: 3 }, arenas: ['sands'], fill: 4, grade: 'easy' };

test('a page from somewhere else does not come in, and one with other rules is told so', async () => {
  const stranger = device({ name: VISIT }, { origin: 'https://other.example' }), old = device({ name: VISIT }, { build: 'v0' });
  await until(() => old.ended === 'version');
  await until(() => stranger.sockets[0]!.readyState === WebSocket.CLOSED);
  expect([stranger.got, server.rooms.size]).toEqual([[], 0]);
});

test('a room counts as playing while somebody is in a match, until it is stopped or they are gone', async () => {
  const a = device({ name: VISIT }), b = device({ name: VISIT });
  a.sit('a'); b.sit('b');
  await until(() => a.people().length === 2);
  await playing(0);
  a.say({ t: 'go', wish: WISH });
  await playing(1);
  a.say({ t: 'stop' });
  await playing(0);
  a.say({ t: 'go', wish: WISH });
  await playing(1);
  a.end(); b.end();
  await playing(0);
});

test('two rooms with a code, and nonsense from one disturbs neither', async () => {
  const a = device({ create: true });
  a.sit('a', { visit: false });
  await until(() => a.people().length === 1);
  expect(isCode(a.session.code)).toBe(true);
  const b = device({ code: a.session.code.toLowerCase() }), lost = device({ code: a.session.code === 'AAAA' ? 'BBBB' : 'AAAA' });
  b.sit('b', { visit: false });
  await until(() => a.people().length === 2 && lost.ended === 'notFound');
  const other = device({ code: a.session.code });
  other.sit('a', { visit: false, key: 'wrong' });
  await until(() => other.no() === 'taken');
  for (const text of ['x', '{"t":"kick"}', '{"t":"in","at":1,"inputs":[["x"]]}', JSON.stringify({ t: 'go', wish: { ...WISH, arenas: ['moon'] } })]) b.session.send(text);
  b.say({ t: 'in', at: 1, inputs: [[NOTHING + 16]] });
  b.say({ t: 'here' });
  a.say({ t: 'go', wish: WISH });
  await playing(1);
  expect([a.people(), b.ended]).toEqual([['a', 'b'], '']);
});

test('after a new start of the server they are together again with the same code', async () => {
  const [a, b] = [1, 2].map(() => device({ code: 'ABCD', again: true })) as [ReturnType<typeof device>, ReturnType<typeof device>];
  a.sit('a', { visit: false }); b.sit('b', { visit: false });
  await until(() => a.people().length === 2);
  expect([a.session.code, b.session.code]).toEqual(['ABCD', 'ABCD']);
});

test('a room that breaks takes no other one with it', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined), a = device({ name: VISIT }), b = device({ name: `${VISIT}-2` });
  a.sit('a'); b.sit('b');
  await until(() => a.people().length === 1 && b.people().length === 1);
  (server.rooms.find(`name ${VISIT}`) as unknown as { runner: { game: Room } }).runner.game.tick = () => { throw new Error('broken'); };
  await until(() => a.ended === 'broken');
  const { length } = b.got;
  await until(() => b.got.length > length + 5);
  expect([server.rooms.size, log.mock.calls.length]).toEqual([1, 1]);
  log.mockRestore();
});

test('codes as people write them', () => {
  expect(readCode('ab-cd')).toBe('ABCD');
  expect(readCode('https://game.example/?x=1#room=ABCD')).toBe('ABCD');
  expect(readCode('AB CD EF')).toHaveLength(CODE_LENGTH);
  expect([isCode('ABC1'), isCode('abcd')]).toEqual([false, false]);
});
