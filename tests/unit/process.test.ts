/** The server as it runs online: the built file as a process of its own, behind a web server that says where somebody comes from. */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { get } from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { WebSocket } from 'ws';
import type { ToDevice, ToServer } from '../../src/net/messages';
import { rulesNow } from '../../tools/rules.mjs';

const PAGE = 'https://game.example', folder = mkdtempSync(join(tmpdir(), 'morituri-')), at = join(folder, 's.sock');
let child: ChildProcess, said = '';
const sleep = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });
const until = async (check: () => boolean | Promise<boolean>, seconds = 5): Promise<void> => { for (let i = 0; i < seconds * 50 && !(await check()); i++) await sleep(20); expect(await check()).toBe(true); };
const health = () => new Promise<unknown>((done) => { get({ socketPath: at, path: '/healthz' }, (res) => { let text = ''; res.on('data', (d) => { text += String(d); }).on('end', () => done(JSON.parse(text))); }).on('error', () => done(null)); });

beforeAll(async () => {
  await promisify(execFile)('npx', ['vite', 'build', '--config', 'vite.server.config.ts', '--logLevel', 'error', '--outDir', folder]);
  child = spawn(process.execPath, [join(folder, 'server.mjs')], { env: { SOCKET: at, ORIGINS: PAGE }, stdio: ['ignore', 'ignore', 'pipe'] });
  child.stderr!.on('data', (d) => { said += String(d); });
  await until(async () => !!(await health()));
}, 60_000);
afterAll(() => { child.kill(); rmSync(folder, { recursive: true, force: true }); });

function device(address: string) {
  const got: ToDevice[] = [], ws = new WebSocket(`ws+unix:${at}:/ws`, { origin: PAGE, headers: { 'x-forwarded-for': `9.9.9.9, ${address}` } });
  const d = {
    got, ws, closed: '',
    say: (message: ToServer) => ws.send(JSON.stringify(message)),
    hi: (room: string, id = 'a', version = rulesNow()) => d.say({ t: 'hi', version, room, seats: [{ id, key: 'k', name: id, color: '#d8372f' }], group: { revision: 1, people: [id] } }),
    no: () => got.flatMap((m) => (m.t === 'no' ? [m.why] : [])).join(),
  };
  ws.on('message', (data) => { got.push(JSON.parse(String(data)) as ToDevice); });
  ws.on('close', (code) => { d.closed ||= String(code); });
  ws.on('error', (e) => { d.closed ||= e.message; });
  return d;
}
const settled = (all: ReturnType<typeof device>[]) => until(() => all.every((d) => d.closed || d.ws.readyState === WebSocket.OPEN));

test('whoever asks and is gone before the answer changes nothing', async () => {
  for (const head of ['Origin: https://other.example\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n', `Origin: ${PAGE}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n`, 'no header\r\n']) {
    await Promise.all(Array.from({ length: 100 }, async (_, i) => {
      await sleep(i * 3);
      await new Promise<void>((done) => { const c = connect(at, () => { c.write(`GET /ws HTTP/1.1\r\nHost: a\r\n${head}\r\n`, () => c.destroy()); }).on('error', () => undefined).on('close', () => done()); });
    }));
  }
  await sleep(200);
  expect([child.exitCode, await health(), said]).toEqual([null, { ok: true, build: '__BUILD__', playing: 0 }, '']);
}, 15_000);

test('many who say nothing of ours take no place from others, and are let go', async () => {
  const idle = Array.from({ length: 45 }, () => device('203.0.113.1'));
  await settled(idle);
  const inside = idle.filter((d) => !d.closed), other = device('203.0.113.2');
  expect(inside).toHaveLength(40);
  inside.slice(0, 20).forEach((d) => d.say({ t: 'ping', n: 1 }));
  await settled([other]);
  other.hi('idle');
  await until(() => other.got.some((m) => m.t === 'whole'));
  await until(() => idle.every((d) => d.closed), 9);
  expect(other.closed).toBe('');
  const late = device('203.0.113.1');
  await settled([late]);
  expect(late.closed).toBe('');
  [other, late].forEach((d) => d.ws.terminate());
}, 20_000);

test('one connection has one room, one address a few, and other rules none at all', async () => {
  const old = Array.from({ length: 10 }, () => device('203.0.113.3'));
  await settled(old);
  old.forEach((d, i) => d.hi(`old${i}`, 'a', 'older'));
  await until(() => old.every((d) => d.no() === 'version'));
  const all = Array.from({ length: 7 }, () => device('203.0.113.3')), other = device('203.0.113.4');
  await settled([...all, other]);
  for (const [i, d] of all.entries()) { d.hi(`r${i}`); await until(() => d.got.length > 0); }
  other.hi('r9');
  await until(() => other.got.length > 0);
  expect([...all, other].map((d) => d.no())).toEqual(['', '', '', '', '', '', 'full', '']);
  // Rooms that everybody has left make room for new ones of the same people
  all[0]!.ws.terminate();
  await sleep(100);
  all[6]!.hi('r6');
  await until(() => all[6]!.got.some((m) => m.t === 'whole'));
  all[1]!.hi('r8');
  await until(() => all[1]!.closed === '1008');
  [...old, ...all, other].forEach((d) => d.ws.terminate());
}, 15_000);
