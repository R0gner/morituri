/** npm run balance -- --rounds 2000. Puts tools/balance.ts together and plays in up to 4 threads. */
import { build } from 'vite';
import { rmSync } from 'node:fs';
import { availableParallelism, setPriority } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

const root = fileURLToPath(new URL('..', import.meta.url)), outDir = `${root}node_modules/.cache/balance-${process.pid}`, built = pathToFileURL(`${outDir}/balance.js`).href;
setPriority(10);                                    // others work on this machine as well
await build({ root, configFile: false, publicDir: false, logLevel: 'error', build: { ssr: 'tools/balance.ts', outDir, emptyOutDir: true, target: 'node22' } });
const { optionsOf, jobsOf, report } = await import(built), options = optionsOf(process.argv.slice(2)), jobs = jobsOf(options), began = Date.now();
const threads = Math.min(4, options.threads, availableParallelism()), results = [];
await Promise.all(Array.from({ length: threads }, () => new Promise((done, failed) => {
  const worker = new Worker(`import('${built}').then(({ playJob }) => { const { parentPort } = require('node:worker_threads'); parentPort.on('message', (job) => parentPort.postMessage(playJob(job))); parentPort.postMessage(null); });`, { eval: true });
  worker.on('error', failed);
  worker.on('message', (result) => {
    if (result) results.push(result);
    const job = jobs.pop();
    if (job) { worker.postMessage(job); return; }
    void worker.terminate().then(done);
  });
})));
console.log(report(options, results.sort((a, b) => a.id - b.id)));
console.log(`\n${((Date.now() - began) / 1000).toFixed(0)} s in ${threads} threads`);
rmSync(outDir, { recursive: true, force: true });
