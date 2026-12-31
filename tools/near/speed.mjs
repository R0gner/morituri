/**
 * What the fine gladiator from close by costs on a real graphics chip (src/view/near.ts):
 *   node tools/near/speed.mjs [today,near] [rounds] [width x height] [webgpu|webgl|old]
 * Eight bots play in the picture of the game, once with the gladiator of today everywhere and once with the fine one. It starts the page by
 * itself and does not wait for the screen, so every picture says how long it really took. BROWSER_CHANNEL=msedge takes another browser.
 * Steps on the way to the chip only happen while a round begins, as when people play, although there are only bots here.
 *   above    the fight, from the third round on      kill     1.3 s after the last kill      winner   until the camera goes back up
 *   begin1   the 2.5 s in which the first round begins, begin2 the second one: the fine one gets ready there. fight1, fight2: right after it
 * The numbers are milliseconds: half of the pictures, 95 and 99 of 100, and the longest one.
 */
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const [which = 'today,near', rounds = '6', size = '1920x1080', renderer = 'webgpu'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
// SOFT=1: only to see whether this works at all, the processor draws two people in quick motion
const FLAGS = process.env.SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--render-node-override=/dev/null'] : ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--disable-gpu-vsync', '--disable-frame-rate-limit'];
const LONGEST = Number(rounds) * 70_000 + 120_000;
const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error', optimizeDeps: { include: ['three/webgpu', 'three/addons/loaders/GLTFLoader.js'] } });
await server.listen();
const { port } = server.httpServer.address();
try {
  for (const one of which.split(',')) {
    const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'chrome', headless: !!process.env.SOFT, args: FLAGS });
    try {
      const page = await browser.newPage({ viewport: { width, height } });
      page.setDefaultTimeout(LONGEST);
      page.on('pageerror', (e) => console.log('WRONG', String(e)));
      await page.goto(`http://127.0.0.1:${port}/?renderer=${renderer}#play=bots&people=${process.env.SOFT ? '2&speed=8' : 8}&arena=sands&seed=3`);
      await page.waitForFunction(() => window.morituri?.game.world);
      const { rows, ...about } = await page.evaluate(measure, { near: one === 'near', rounds: Number(rounds) });
      console.log(`\n${one}  ${JSON.stringify(about)}`);
      for (const [name, row] of Object.entries(rows)) console.log(`  ${name.padEnd(7)} ${row}`);
    } finally { await browser.close(); }
  }
} finally { await server.close(); }

/** Runs in the page. The page and this share the same modules, so what is changed here is changed there. */
async function measure({ near, rounds }) {
  const { GRADES, Watch, settings } = await import('/src/view/settings.ts'), { Near } = await import('/src/view/near.ts'), { game, view } = window.morituri;
  // Always the best quality, however slow it is, and with it or without
  settings.quality = 'high';
  Watch.prototype.next = () => 'high';
  GRADES.high.near = near;
  let state = 'none', readyIn = 0, round = 0, shots = 0, fine = 0, overFor = 0, last = 0, since = 0, wasOver = false;
  const next = Near.prototype.next, close = Near.prototype.close;
  Near.prototype.next = function (figures, colors, wanted, calm) {
    next.call(this, figures, colors, wanted, calm && game.world.phase === 'rise');
    state = this.state;
    if (!readyIn && this.ready(figures)) readyIn = round;
  };
  Near.prototype.close = function (on, figures) { close.call(this, on, figures); if (on) fine++; };
  await view.ready;
  // From the beginning, now that something is seen: nothing has got ready behind a menu, that is the worst case
  game.start({ goal: { kind: 'first', rounds: 999 }, arenas: ['sands'], seed: 3 }, game.people, 'middle');
  const all = {}, note = (name, ms) => { (all[name] ??= []).push(ms); };
  await new Promise((done) => {
    // Rounds count from now on
    round = 1;
    const picture = game.picture.bind(game);
    game.picture = (seconds) => {
      const now = performance.now(), ms = last ? now - last : 0, { phase } = game.world, over = phase === 'over';
      last = now;
      if (wasOver && !over) { round++; since = 0; }
      if (over && !wasOver) { overFor = 0; shots++; }
      wasOver = over;
      since += ms / 1000;
      if (over) overFor += ms / 1000;
      const early = round <= 2;
      if (ms && ms < 5000) {
        if (over) { if (overFor < 1.3) note('kill', ms); else if (overFor < 3.5) note('winner', ms); }
        else if (phase === 'rise') note(early ? `begin${round}` : 'begin', ms);
        else if (early) { if (since < 12) note(`fight${round}`, ms); }
        else note('above', ms);
      }
      if (round > rounds) { game.picture = picture; done(); return; }
      picture(seconds);
    };
  });
  const of = (list) => { const s = list.toSorted((a, b) => a - b), at = (part) => s[Math.min(s.length - 1, Math.floor(s.length * part))].toFixed(1); return `${at(0.5)} / ${at(0.95)} / ${at(0.99)}   longest ${s.at(-1).toFixed(1)}   over 33 ms: ${s.filter((n) => n > 33).length} of ${s.length}`; };
  const gl = document.createElement('canvas').getContext('webgl2'), info = gl?.getExtension('WEBGL_debug_renderer_info'), canvas = document.querySelector('canvas');
  const rows = Object.fromEntries(['begin1', 'fight1', 'begin2', 'fight2', 'begin', 'above', 'kill', 'winner'].filter((n) => all[n]).map((n) => [n, of(all[n])]));
  return { state, readyInRound: readyIn, shots, fineShots: fine, way: view.way, quality: view.now.quality, textures: view.now.textures, field: `${canvas.width}x${canvas.height}`, chip: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '?', rows };
}
