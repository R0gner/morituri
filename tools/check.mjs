/** npm run look: puts tools/check/adapter.ts together for couchgames-check. --record: makes the plays in tests/plays/ anew instead. */
import { build } from 'vite';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { getPriority, setPriority } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = process.cwd().replaceAll('\\', '/'), outDir = `${root}/dist-check`, pretended = `${root}/tools/check/pretended.ts`, SELF = '?own';
if (getPriority() < 10) setPriority(10);            // others work on this machine as well
/** The same as `vi.mock` in the test: nobody draws, and no model is loaded */
const instead = {
  name: 'instead', enforce: 'pre',
  load(id) {
    if (id === `${root}/src/view/renderer.ts`) return `import { renderer } from '${pretended}'; export const { createRenderer, wayOf, instead, readable } = renderer;`;
    if (id === `${root}/src/view/fighter/model.ts`) return `import { model } from '${pretended}'; export * from '${id}${SELF}'; export const { makeMesh, loadShape } = model;`;
    return undefined;
  },
};
await build({ root, configFile: false, publicDir: false, logLevel: 'error', plugins: [instead], build: { ssr: 'tools/check/adapter.ts', outDir, emptyOutDir: true, target: 'node22', assetsInlineLimit: 0, rollupOptions: { output: { entryFileNames: 'adapter.js' } } } });
if (process.argv.includes('--record')) {
  const { recorded } = await import(pathToFileURL(`${outDir}/adapter.js`).href), { write } = await import('couchgames-check/check');
  const version = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: fileURLToPath(new URL('..', import.meta.url)) }).toString().trim();
  for (const [name, play] of Object.entries(await recorded(version))) writeFileSync(`${root}/tests/plays/${name}.json`, write(play));
}
