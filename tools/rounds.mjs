/** npm run rounds [-- --rows 40 --from 1 --steps 1500 --rates 60,144 --list]: tools/check/rounds.ts in up to 4 threads */
import { rmSync } from 'node:fs';
import { availableParallelism, getPriority, setPriority } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { together } from './check/together.mjs';

const outDir = `${fileURLToPath(new URL('..', import.meta.url))}node_modules/.cache/rounds-${process.pid}`, built = pathToFileURL(`${outDir}/rounds.js`).href;
if (getPriority() < 10) setPriority(10);            // others work on this machine as well
await together('rounds', outDir);
try {
  const { optionsOf, jobsOf, report } = await import(built), options = optionsOf(process.argv.slice(2)), jobs = jobsOf(options).reverse(), began = Date.now(), results = [];
  const threads = Math.min(4, options.threads, availableParallelism());
  await Promise.all(Array.from({ length: threads }, () => new Promise((done, failed) => {
    const worker = new Worker(`import('${built}').then(({ playJob }) => { const { parentPort } = require('node:worker_threads'); parentPort.on('message', (job) => { playJob(job).then((r) => parentPort.postMessage(r)); }); parentPort.postMessage(null); });`, { eval: true });
    worker.on('error', failed);
    worker.on('message', (result) => {
      if (result) results.push(result);
      const job = jobs.pop();
      if (job) { worker.postMessage(job); return; }
      void worker.terminate().then(done);
    });
  })));
  console.log(report(options, results.sort((a, b) => a.row - b.row)));
  console.log(`\n${((Date.now() - began) / 1000).toFixed(0)} s in ${threads} threads`);
} finally { rmSync(outDir, { recursive: true, force: true }); }
