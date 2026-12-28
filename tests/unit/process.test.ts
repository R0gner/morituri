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
  const ws = new WebSocket(`ws+unix:${at}:/ws`, { origin: PAGE, headers: { 'x-forwarded-for': `9.9.9.9, ${address}` } }), got: { t: string; code?: string }[] = [];
  const d = {
    got, ws, closed: '',
    enter: (into: object, build = rulesNow()) => ws.send(JSON.stringify({ t: 'enter', build, into, hello: null, about: { score: 0, hidden: false, direct: false } })),
    /** Why it did not come in, '' if it did */
    no: () => got.find((m) => m.t === 'error')?.code ?? '',
    inside: () => got.some((m) => m.t === 'welcome'),
  };
  ws.on('message', (data, binary) => { if (!binary) got.push(JSON.parse(String(data)) as { t: string }); });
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

test('the address is the one that the web server has written, and only so many come from it', async () => {
  const idle = Array.from({ length: 45 }, () => device('203.0.113.1'));
  await settled(idle);
  await until(() => idle.filter((d) => d.no() === 'busy').length === 5);
  const other = device('203.0.113.2');
  await settled([other]);
  other.enter({ name: 'the-visit-of-a-lobby' });
  await until(other.inside);
  expect(other.closed).toBe('');
  [...idle, other].forEach((d) => d.ws.terminate());
}, 20_000);

test('one address has a few rooms, and other rules none at all', async () => {
  const old = device('203.0.113.3'), all = Array.from({ length: 6 }, () => device('203.0.113.3')), other = device('203.0.113.4');
  await settled([old, ...all, other]);
  old.enter({ create: true }, 'older');
  await until(() => old.no() === 'version');
  for (const d of all) { d.enter({ create: true }); await until(() => d.got.length > 0); }
  other.enter({ create: true });
  await until(other.inside);
  expect(all.map((d) => d.no())).toEqual(['', '', '', '', '', 'busy']);
  [old, ...all, other].forEach((d) => d.ws.terminate());
}, 15_000);
