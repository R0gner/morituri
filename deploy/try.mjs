/**
 * node deploy/try.mjs: opens release/ in Chrome with the headers it will have online, and lets two pretended devices play on its server.
 * Fails if the headers forbid something, a file is missing or the server does not do what the home server needs.
 */
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer, get } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { rulesNow } from '../tools/rules.mjs';
import { Device, sleep } from './device.mjs';
import { HEADERS } from './headers.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const WEB = join(import.meta.dirname, '../release/web'), wrong = new Set();
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname, file = path === '/' ? '/index.html' : path;
  const data = await readFile(join(WEB, file)).catch(() => null);
  if (!data) { wrong.add(`missing: ${path}`); res.writeHead(404).end(); return; }
  res.writeHead(200, { ...HEADERS, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data);
});

/** In a folder without node_modules around it, as in the container */
async function playing() {
  const folder = mkdtempSync(join(tmpdir(), 'morituri-')), socket = join(folder, 'server.sock'), origin = 'https://morituri.maxkroner.de', address = `ws+unix:${socket}:/ws`;
  const child = spawn(process.execPath, ['--input-type=module', '-'], { cwd: folder, env: { SOCKET: socket, ORIGINS: origin }, stdio: ['pipe', 'ignore', 'inherit'] });
  child.stdin.end(readFileSync(join(WEB, '../server.mjs')));
  const healthy = () => new Promise((done) => {
    get({ socketPath: socket, path: '/healthz' }, async (res) => done(JSON.parse(Buffer.concat(await res.toArray())))).on('error', () => done(null));
  });
  const check = (fine, what) => { if (!fine) wrong.add(`server: ${what}`); };
  let state = null;
  for (let i = 0; i < 50 && !state; i++) { await sleep(100); state = await healthy(); }
  const { build } = JSON.parse(readFileSync(join(WEB, 'version.json'), 'utf8')), version = rulesNow();
  check(state?.build === build, `/healthz says ${JSON.stringify(state)} instead of the build ${build}`);
  check(state?.playing === 0, 'somebody plays although nobody is there');
  if (state) {
    const a = new Device(address, { origin, version, room: 'try-of-a-finished-build', name: 'a' }), b = new Device(address, { origin, version, room: 'try-of-a-finished-build', name: 'b' });
    const old = new Device(address, { origin, version: 'older', room: 'try-of-a-finished-build', name: 'c' }), stranger = new Device(address, { origin: 'https://example.com', version, room: 'try-of-a-finished-build', name: 'd' });
    await sleep(500);
    check(a.people.length === 2 && b.people.length === 2, `in the room are ${a.people.length} and ${b.people.length} instead of 2`);
    check(old.refused === 'version', 'a page with other rules is not told so');
    check(stranger.closed?.includes('403'), 'a page from elsewhere may connect');
    a.go();
    a.play(); b.play();
    await sleep(2500);
    state = await healthy();
    check(state?.playing === 1, `/healthz says that there are matches in ${state?.playing} rooms instead of 1`);
    check(a.tick > 120 && b.trips.length > 10, `after 3 seconds a is at tick ${a.tick}, b got ${b.trips.length} answers`);
    const both = Array.from(a.sums).filter(([tick]) => b.sums.has(tick));
    check(both.length > 0 && both.every(([tick, sum]) => b.sums.get(tick) === sum), 'the two do not get the same stage');
    [a, b, old, stranger].forEach((d) => d.end());
  }
  child.kill();
  rmSync(folder, { recursive: true, force: true });
}
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const address = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome' });
await Promise.all([playing(), ...['', '#lab', '#play=bots&seed=1'].map(async (where) => {
  const page = await browser.newPage();
  await page.exposeFunction('forbidden', (what) => { wrong.add(`forbidden at ${where || 'the start'}: ${what}`); });
  await page.addInitScript(() => addEventListener('securitypolicyviolation', (e) => window.forbidden(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`)));
  await page.goto(address + where);
  await page.waitForTimeout(6000);
})]);
await browser.close();
server.close();
if (wrong.size) {
  console.log([...wrong].map((w) => `::error::${w}`).join('\n'));
  console.log('See deploy/README.md');
  process.exit(1);
}
console.log('Nothing is forbidden, nothing is missing, and two can play.');
