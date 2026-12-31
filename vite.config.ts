import { defineConfig } from 'vite';
import { rulesNow, versionNow } from './tools/rules.mjs';

// Relative addresses, so that the game can lie in any folder. Televisions and phones may be old.
export default defineConfig({
  base: './',
  define: { __RULES__: JSON.stringify(rulesNow()), __VERSION__: JSON.stringify(versionNow()) },
  build: { target: ['safari14', 'chrome87'], chunkSizeWarningLimit: 2000 },
  // Playing online with `npm run dev`: `npm run server` next to it
  server: { proxy: { '/ws': { target: 'ws://localhost:8090', ws: true } } },
});
