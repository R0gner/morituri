/** Puts a file of tools/check/ together for node. The same as `vi.mock` in the test: nobody draws, and no model is loaded. */
import { build } from 'vite';

const root = process.cwd().replaceAll('\\', '/'), pretended = `${root}/tools/check/pretended.ts`, SELF = '?own';
const instead = {
  name: 'instead', enforce: 'pre',
  load(id) {
    if (id === `${root}/src/view/renderer.ts`) return `import { renderer } from '${pretended}'; export const { createRenderer, wayOf, instead, readable } = renderer;`;
    if (id === `${root}/src/view/fighter/model.ts`) return `import { model } from '${pretended}'; export * from '${id}${SELF}'; export const { makeMesh, loadShape } = model;`;
    return undefined;
  },
};
/** Gives a folder with `name`.js in it */
export const together = (name, outDir) => build({ root, configFile: false, publicDir: false, logLevel: 'error', plugins: [instead], build: { ssr: `tools/check/${name}.ts`, outDir, emptyOutDir: true, target: 'node22', assetsInlineLimit: 0, rollupOptions: { output: { entryFileNames: `${name}.js` } } } });
