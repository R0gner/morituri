/**
 * Pictures of the samples next to each other: node tools/near/shots.mjs <folder> <set,set,...> <version,version,...>
 * `game` is the gladiator of today. Drawn by the processor, so that no graphics chip is touched. nice and taskset are up to whoever calls it.
 */
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const [folder, sets, list = 'game'] = process.argv.slice(2), names = list.split(',');
const WIN = { pose: 'win-sky-greatsword', time: 1.7, round: -2.75 }, CHEST = { aim: 1.42, far: 2.4, high: 0.1 };
/** Each one is the same for every version */
const SETS = {
  body: [{ ...WIN, width: 800, height: 1100 }],
  close: [{ ...WIN, ...CHEST, width: 800, height: 900 }],
  arms: [{ pose: 'win-roar-greatsword', time: 1.6, round: -2.9, aim: 1.25, width: 800, height: 1100 }],
  stand: [{ pose: 'stand-roundShield', time: 1, round: -2.6, width: 800, height: 1100 }],
  back: [{ ...WIN, round: 0.35, width: 800, height: 1100 }],
  hold: [{ pose: 'strike-greatsword', time: 0.28, round: -2.6 }, { pose: 'fall-back', time: 2.95, round: -2.3 }, { pose: 'die-back', time: 1.9, round: -2.2, aim: 0.4, high: 0.5 }, { pose: 'die-face', time: 1.9, round: -2.2, aim: 0.4, high: 0.5 }].map((w) => ({ ...w, width: 640, height: 700 })),
  cost: [1, 8].map((count) => ({ pose: 'stand-greatsword', time: 0.5, round: -2.75, far: 6, width: 960, height: 540, count, times: 5 })),
};
/** WISH='{"far":1}' changes something of all of them */
const other = JSON.parse(process.env.WISH ?? '{}');
const wanted = sets.split(',').flatMap((set) => {
  if (!SETS[set]) throw new Error(`There are: ${Object.keys(SETS).join(', ')}`);
  return SETS[set].map((own, i, all) => ({ wish: { ...own, ...other }, file: `${set}${all.length > 1 ? i : ''}` }));
});
mkdirSync(folder, { recursive: true });
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error', optimizeDeps: { include: ['three/webgpu', 'three/addons/loaders/GLTFLoader.js'] } });
await server.listen();
const { port } = server.httpServer.address(), browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--render-node-override=/dev/null', '--disable-accelerated-video-decode'] });
try {
  for (const name of names) for (const { wish, file } of wanted) {
    const page = await browser.newPage({ viewport: { width: wish.width, height: wish.height } });
    page.on('pageerror', (e) => console.log('WRONG', String(e)));
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log('SAYS', m.text().slice(0, 300)); });
    await page.goto(`http://127.0.0.1:${port}/tools/near/index.html`);
    await page.waitForFunction(() => 'draw' in window, null, { timeout: 60000 });
    const began = Date.now(), told = await page.evaluate((w) => window.draw(w), { ...wish, version: name === 'game' ? null : name });
    writeFileSync(`${folder}/${file}-${name}.png`, await page.screenshot());
    console.log(file, name, JSON.stringify(told), Date.now() - began, 'ms');
    await page.close();
  }
} finally { await browser.close(); await server.close(); }
