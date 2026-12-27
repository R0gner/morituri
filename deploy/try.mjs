/** node deploy/try.mjs: opens release/ in Chrome with the headers it will have online. Fails if they forbid something or a file is missing. */
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { HEADERS } from './headers.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' };
const WEB = join(import.meta.dirname, '../release/web'), wrong = new Set();
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname, file = path === '/' ? '/index.html' : path;
  const data = await readFile(join(WEB, file)).catch(() => null);
  if (!data) { wrong.add(`missing: ${path}`); res.writeHead(404).end(); return; }
  res.writeHead(200, { ...HEADERS, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(data);
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const address = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(['', '#lab', '#play=bots&seed=1'].map(async (where) => {
  const page = await browser.newPage();
  await page.exposeFunction('forbidden', (what) => { wrong.add(`forbidden at ${where || 'the start'}: ${what}`); });
  await page.addInitScript(() => addEventListener('securitypolicyviolation', (e) => window.forbidden(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`)));
  await page.goto(address + where);
  await page.waitForTimeout(6000);
}));
await browser.close();
server.close();
if (wrong.size) {
  console.log([...wrong].map((w) => `::error::${w}`).join('\n'));
  console.log('See deploy/README.md');
  process.exit(1);
}
console.log('Nothing is forbidden and nothing is missing.');
