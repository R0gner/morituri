/**
 * How long a picture takes: eight people, twenty things more, without waiting for the screen. For a page that runs already:
 *   npm run dev      and then      node tools/speed.mjs [http://localhost:5197] [webgpu,webgl,old] [1920x1080,2560x1440,3840x2160]
 * The three numbers: so quick are half, 95 of 100 and 99 of 100 pictures. 60 per second need less than 16.7 ms.
 * Behind them: how large the field was drawn in the end.
 * BROWSER_CHANNEL=msedge takes another browser than Chrome, empty the one of Playwright.
 * It needs a real graphics chip and says which one it got. On a busy machine everything takes longer: the load stands behind it.
 */
import { loadavg } from 'node:os';
import { chromium } from '@playwright/test';

const [page = 'http://localhost:5197', renderers = 'webgpu,webgl,old', sizes = '1920x1080'] = process.argv.slice(2), SECONDS = 5;
const CHROME = ['--use-angle=vulkan', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-features=Vulkan', '--enable-unsafe-webgpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'];

for (const size of sizes.split(',')) for (const renderer of renderers.split(',')) {
  const [width, height] = size.split('x').map(Number);
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome', args: CHROME });
  try {
    const tab = await browser.newPage({ viewport: { width, height } });
    await tab.goto(`${page}/?renderer=${renderer}#play=bots&people=8&arena=sands&seed=3`);
    await tab.waitForFunction(() => window.morituri?.game.world, null, { timeout: 10_000 });
    await tab.waitForTimeout(1500);                 // the models arrive
    const { picture, processor, field, chip } = await tab.evaluate(measure, SECONDS);
    console.log(`${size} ${renderer.padEnd(7)} picture ${picture} ms, processor ${processor} ms, ${field}, load ${loadavg()[0].toFixed(1)}, ${chip}`);
  } finally { await browser.close(); }
}

/** Runs in the page */
async function measure(seconds) {
  const { game } = window.morituri, kinds = ['sword', 'spear', 'axe', 'roundShield', 'largeShield', 'greatsword', 'halberd', 'longSpear', 'stone'];
  game.step(152);
  const { world } = game, { width, height } = world.arena;
  for (let i = 0; i < 20; i++) {
    const flies = i >= 14;
    world.things.push({
      id: world.nextThing++, kind: kinds[i % kinds.length], mode: flies ? 'air' : 'ground', x: ((i + 0.5) / 20) * width, y: (i * 3.7) % height, vx: 0.01, vy: 0,
      height: flies ? 1.2 : 0, angle: i, spin: flies ? 18 : 0, owner: flies ? i % 8 : -1, crossed: 0, falls: 0, passed: [],
    });
  }
  const processor = [], between = [], picture = game.picture.bind(game);
  game.picture = (s) => { const t = performance.now(); picture(s); processor.push(performance.now() - t); };
  game.auto = true;
  await new Promise((done) => {
    let last = performance.now();
    const end = last + seconds * 1000;
    const next = () => {
      const now = performance.now();
      between.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(next);
      else done();
    };
    requestAnimationFrame(next);
  });
  const of = (list) => { const sorted = list.toSorted((a, b) => a - b); return [0.5, 0.95, 0.99].map((part) => sorted[Math.floor(sorted.length * part)].toFixed(1)).join(' / '); };
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info');
  const { width: wide, height: high } = document.querySelector('canvas');
  return { picture: of(between), processor: of(processor), field: `drawn ${wide}x${high}`, chip: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown' };
}
