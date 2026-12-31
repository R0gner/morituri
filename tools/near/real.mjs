/**
 * The last kill and the winner in the picture of the game: node tools/near/real.mjs <folder> <today|near> [blood|clean] [seed] [seconds,...] [renderer]
 * Drawn by the processor, so that no graphics chip is touched. nice and taskset are up to whoever calls it.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const [folder, which, blood = 'blood', seed = '3', at = '0.9,2.9', renderer] = process.argv.slice(2);
mkdirSync(folder, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error', optimizeDeps: { include: ['three/webgpu', 'three/addons/loaders/GLTFLoader.js'] } });
await server.listen();
const { port } = server.httpServer.address(), browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--render-node-override=/dev/null', '--disable-accelerated-video-decode'] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } }), began = Date.now();
  page.on('pageerror', (e) => console.log('WRONG', String(e)));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('SAYS', m.text().slice(0, 300)); });
  await page.goto(`http://127.0.0.1:${port}/tools/near/real.html`);
  await page.waitForFunction(() => 'begin' in window, null, { timeout: 60000 });
  console.log(JSON.stringify(await page.evaluate((w) => window.begin(w), { near: which === 'near', blood: blood === 'blood', seed: Number(seed), count: 4, renderer })), Date.now() - began, 'ms');
  await page.evaluate(() => window.go(-0.2, 150, 160, 90));
  for (const second of at.split(',')) {
    console.log(second, JSON.stringify(await page.evaluate((s) => window.go(s, 5, 1920, 1080), Number(second))), Date.now() - began, 'ms');
    writeFileSync(`${folder}/real-${which}-${blood}-${second}.png`, await page.screenshot());
  }
} finally { await browser.close(); await server.close(); }
