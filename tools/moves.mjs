/** npm run moves -- --most 60 --only roll --kind weapon,limb. Puts tools/movements.ts together and looks at every movement of the lab. */
import { build } from 'vite';
import { rmSync, writeFileSync } from 'node:fs';
import { getPriority, setPriority } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), outDir = `${root}node_modules/.cache/moves-${process.pid}`, args = process.argv.slice(2);
const option = (name, other) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : other);
if (getPriority() < 10) setPriority(10);            // others work on this machine as well
// The figures ask for their model, which is not there and not needed
process.on('unhandledRejection', () => {});
try {
  await build({ root, configFile: false, publicDir: false, logLevel: 'error', build: { ssr: 'tools/movements.ts', outDir, emptyOutDir: true, target: 'node22', assetsInlineLimit: 0 } });
  const { ALL, look, report, thrownReport } = await import(pathToFileURL(`${outDir}/movements.js`).href), only = new RegExp(option('only', '.')), kinds = option('kind', '');
  if (args.includes('--thrown')) console.log(thrownReport(only));
  const began = Date.now(), found = args.includes('--thrown') ? [] : ALL.filter(({ id }) => only.test(id)).flatMap((move) => look(move)).filter(({ kind }) => !kinds || kinds.split(',').includes(kind));
  console.log(report(found, Number(option('most', 60))));
  if (args.includes('--save')) writeFileSync(option('save'), JSON.stringify(found));
  console.log(`\n${ALL.length} movements in ${((Date.now() - began) / 1000).toFixed(0)} s`);
} finally { rmSync(outDir, { recursive: true, force: true }); }
