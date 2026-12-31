/** npm run look: puts tools/check/adapter.ts together for couchgames-check. --record: makes the plays in tests/plays/ anew instead. */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { getPriority, setPriority } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { together } from './check/together.mjs';

const root = process.cwd().replaceAll('\\', '/'), outDir = `${root}/dist-check`;
if (getPriority() < 10) setPriority(10);            // others work on this machine as well
await together('adapter', outDir);
if (process.argv.includes('--record')) {
  const { recorded } = await import(pathToFileURL(`${outDir}/adapter.js`).href), { write } = await import('couchgames-check/check');
  const version = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: fileURLToPath(new URL('..', import.meta.url)) }).toString().trim();
  for (const [name, play] of Object.entries(await recorded(version))) writeFileSync(`${root}/tests/plays/${name}.json`, write(play));
}
