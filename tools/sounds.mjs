/**
 * Render every game sound, a 60-second fight, and the end of a round into WAV files
 * using the real game mixing chain in headless Chrome OfflineAudioContext (CPU-only, never GPU).
 *
 * Usage:
 *   npm run sounds -- --out <folder> [--only recipes|fight|end|key1,key2] [--stems]
 */
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setPriority } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));

function parseArgs(argv) {
  let out = '';
  let only = '';
  let stems = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' && argv[i + 1]) { out = argv[++i]; continue; }
    if (a === '--only' && argv[i + 1]) { only = argv[++i]; continue; }
    if (a === '--stems') { stems = true; continue; }
  }
  if (!out) {
    console.error('Usage: npm run sounds -- --out <folder> [--only recipes|fight|end|key1,key2] [--stems]');
    process.exit(1);
  }
  return { out: resolve(out), only, stems };
}

async function renderScene(browser, baseUrl, { people, seconds, seed, only, short = false, sliceAroundEnd = false }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const loud = (of, usual) => (!only || only === of ? usual : 0);
  await page.addInitScript(({ length, options, by }) => {
    localStorage.setItem('morituri', JSON.stringify(options));
    let chance = by;
    Math.random = () => {
      chance = (Math.imul(chance, 1664525) + 1013904223) >>> 0;
      return chance / 2 ** 32;
    };
    const Offline = OfflineAudioContext;
    const render = Offline.prototype.startRendering;
    const state = { ctx: null, busy: 0, now: 0, heard: [] };
    Offline.prototype.startRendering = function () {
      state.busy++;
      return render.call(this).finally(() => { state.busy--; });
    };
    window.AudioContext = function () {
      const ctx = new Offline(2, length * 48000, 48000);
      Object.defineProperty(ctx, 'state', { get: () => 'running' });
      return (state.ctx = ctx);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...when) {
      if (this.context === state.ctx) {
        state.heard.push({ recipe: this.buffer?.of ?? 'noise', at: when[0] ?? 0 });
      }
      start.apply(this, when);
    };
    performance.now = () => state.now * 1000;
    Object.assign(window, { ear: { state, render, resume: Offline.prototype.resume } });
  }, {
    length: seconds,
    by: seed,
    options: {
      version: 2,
      goal: { kind: 'first', rounds: 5 },
      sounds: loud('sounds', 8),
      crowd: loud('crowd', 6),
      music: loud('music', 6),
      musicKind: 'own',
    },
  });

  await page.goto(`${baseUrl}/?draw=off&seed=${seed}#play=bots&arena=sands&people=${people}`);
  await page.waitForFunction(() => window.morituri?.game?.world);
  await page.keyboard.press('Shift');

  const result = await page.evaluate(async ([length, once, sliceEnd]) => {
    const { state, render, resume } = window.ear;
    const { game } = window.morituri;
    const { ctx } = state;
    const events = [];
    const states = [];
    const rest = () => new Promise((done) => {
      const c = new MessageChannel();
      c.port1.onmessage = () => done();
      c.port2.postMessage(0);
    });
    const quiet = async () => {
      for (let calm = 0; calm < 4;) {
        await rest();
        calm = state.busy ? 0 : calm + 1;
      }
    };
    const parts = game.options.parts;
    parts.push({
      begin() {},
      show(frame) {
        for (const e of frame.events) events.push({ type: e.type, at: state.now });
        const { phase } = frame.world;
        const match = !!frame.end?.match;
        const was = states[states.length - 1];
        if (was?.phase !== phase || was.match !== match) states.push({ at: state.now, phase, match });
      },
    });
    game.auto = false;
    if (once) Object.assign(game.match.options.goal, { rounds: 1 });

    // Wait for music instruments to render before stepping
    await new Promise((done) => setTimeout(done, 4000));
    await quiet();

    const steps = length * 60 - 2;
    const go = (i) => {
      if (i > steps) return;
      void ctx.suspend(i / 60).then(async () => {
        state.now = i / 60;
        game.step(1);
        await (state.busy ? quiet() : rest());
        go(i + 1);
        void resume.call(ctx);
      });
    };
    go(1);
    const sound = await render.call(ctx);

    const rate = sound.sampleRate;
    let startFrame = 0;
    let endFrame = sound.length;
    let sliceStartSec = 0;
    let sliceEndSec = sound.duration;

    if (sliceEnd) {
      const over = states.find((s) => s.phase === 'over');
      if (over) {
        sliceStartSec = Math.max(0, over.at - 2.5);
        sliceEndSec = Math.min(sound.duration, over.at + 9.5);
        startFrame = Math.floor(sliceStartSec * rate);
        endFrame = Math.min(sound.length, Math.ceil(sliceEndSec * rate));
      }
    }

    const frames = endFrame - startFrame;
    const numCh = sound.numberOfChannels;
    const dataSize = frames * numCh * 2;
    const raw = new ArrayBuffer(44 + dataSize);
    const view = new DataView(raw);
    const putStr = (off, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
    };
    putStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    putStr(8, 'WAVE');
    putStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * numCh * 2, true);
    view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true);
    putStr(36, 'data');
    view.setUint32(40, dataSize, true);

    const channels = Array.from({ length: numCh }, (_, c) => sound.getChannelData(c));
    let pos = 44;
    for (let i = startFrame; i < endFrame; i++) {
      for (let c = 0; c < numCh; c++) {
        const s = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(pos, s < 0 ? s * 32768 : s * 32767, true);
        pos += 2;
      }
    }

    const bytes = new Uint8Array(raw);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }

    return {
      wavBase64: btoa(bin),
      duration: frames / rate,
      sliceStartSec,
      sliceEndSec,
      states,
      eventCount: events.length,
      heardCount: state.heard.length,
    };
  }, [seconds, short, sliceAroundEnd]);

  await context.close();
  if (errors.length) throw new Error(`Page errors during scene render: ${errors.join('; ')}`);
  return result;
}

async function main() {
  setPriority(10);
  const { out, only, stems } = parseArgs(process.argv.slice(2));
  const recipesDir = join(out, 'recipes');
  mkdirSync(recipesDir, { recursive: true });

  const outDir = join(root, `node_modules/.cache/sounds-${process.pid}`);
  console.log('Building test bundle...');
  await build({ root, mode: 'test', logLevel: 'error', build: { outDir, emptyOutDir: true } });

  const port = 25000 + Math.floor(Math.random() * 15000);
  const server = await preview({
    root,
    mode: 'test',
    logLevel: 'error',
    build: { outDir },
    preview: { port, strictPort: true, host: '127.0.0.1' },
  });
  const baseUrl = `http://127.0.0.1:${port}`;

  const browser = await chromium.launch({
    channel: process.env['BROWSER_CHANNEL'] ?? 'chrome',
    args: ['--render-node-override=/dev/null', '--disable-accelerated-video-decode', '--disable-accelerated-video-encode'],
  });

  try {
    const manifestPath = join(out, 'manifest.json');
    const prev = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : { recipes: [], scenes: {} };
    const manifest = {
      recipes: Array.isArray(prev.recipes) ? prev.recipes : [],
      scenes: prev.scenes && typeof prev.scenes === 'object' ? prev.scenes : {},
    };
    const wantAll = !only;
    const onlySet = new Set(only ? only.split(',').map((s) => s.trim()) : []);
    const wantRecipes = wantAll || onlySet.has('recipes') || [...onlySet].some((k) => !['fight', 'end'].includes(k));
    const wantFight = wantAll || onlySet.has('fight');
    const wantEnd = wantAll || onlySet.has('end');

    if (wantRecipes) {
      const page = await browser.newPage();
      await page.goto(`${baseUrl}/?draw=off#lab=sounds`);
      await page.waitForFunction(() => window.morituriSoundLab?.renderLabSound);
      const catalog = await page.evaluate(() => window.morituriSoundLab.labCatalog());
      const filterKeys = !wantAll && !onlySet.has('recipes')
        ? catalog.filter((c) => onlySet.has(c.key))
        : catalog;
      const byKey = new Map(manifest.recipes.map((r) => [r.key, r]));

      console.log(`Rendering ${filterKeys.length} lab sounds...`);
      for (const item of filterKeys) {
        const res = await page.evaluate((k) => window.morituriSoundLab.renderLabSound(k), item.key);
        const file = join(recipesDir, `${item.key}.wav`);
        writeFileSync(file, Buffer.from(res.wavBase64, 'base64'));
        byKey.set(item.key, {
          ...item,
          file: `recipes/${item.key}.wav`,
          duration: Number(res.duration.toFixed(3)),
          takes: res.takes,
          peakDb: Number(res.peakDb.toFixed(1)),
          loudnessDb: Number(res.loudnessDb.toFixed(1)),
          centroidHz: Math.round(res.centroidHz),
        });
      }
      manifest.recipes = catalog.map((c) => byKey.get(c.key)).filter(Boolean);
      await page.close();
      console.log(`Rendered ${filterKeys.length} lab sounds.`);
    }

    if (wantFight) {
      const tracks = stems ? [undefined, 'sounds', 'crowd', 'music'] : [undefined];
      for (const track of tracks) {
        const name = track ? `fight-${track}` : 'fight';
        console.log(`Rendering 60s ${name}...`);
        const res = await renderScene(browser, baseUrl, {
          people: 4,
          seconds: 60,
          seed: 3,
          only: track,
          short: false,
        });
        writeFileSync(join(out, `${name}.wav`), Buffer.from(res.wavBase64, 'base64'));
        manifest.scenes[name] = {
          file: `${name}.wav`,
          duration: Number(res.duration.toFixed(2)),
          states: res.states,
          eventCount: res.eventCount,
          heardCount: res.heardCount,
        };
      }
    }

    if (wantEnd) {
      const tracks = stems ? [undefined, 'sounds', 'crowd', 'music'] : [undefined];
      for (const track of tracks) {
        const name = track ? `round_end-${track}` : 'round_end';
        console.log(`Rendering ${name}...`);
        const res = await renderScene(browser, baseUrl, {
          people: 4,
          seconds: 34,
          seed: 3,
          only: track,
          short: true,
          sliceAroundEnd: true,
        });
        writeFileSync(join(out, `${name}.wav`), Buffer.from(res.wavBase64, 'base64'));
        manifest.scenes[name] = {
          file: `${name}.wav`,
          duration: Number(res.duration.toFixed(2)),
          sliceStartSec: Number(res.sliceStartSec.toFixed(2)),
          sliceEndSec: Number(res.sliceEndSec.toFixed(2)),
          states: res.states,
          eventCount: res.eventCount,
          heardCount: res.heardCount,
        };
      }
    }

    writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`Done. Output written to ${out}`);
  } finally {
    await browser.close();
    server.httpServer.close();
    rmSync(outDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
