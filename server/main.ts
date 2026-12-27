/**
 * The server for playing online: one process, everything in memory, no database. `npm run server` starts it with the page of dist/.
 * SOCKET: the Unix socket to listen on, then it only does /ws and /healthz. Without it: PORT (8090) of this computer, with the page from PAGE (dist).
 * ORIGINS: pages that may connect, with commas between them.
 */
import { startServer } from './server';

declare const __RULES__: string;
const BUILD = '__BUILD__'; // deploy/release.mjs puts it in
const { SOCKET, PORT, PAGE, ORIGINS } = process.env;

const { port } = await startServer({
  at: SOCKET ?? Number(PORT ?? 8090), build: BUILD, version: __RULES__, page: SOCKET ? null : PAGE ?? 'dist',
  origins: ORIGINS ? ORIGINS.split(',').map((o) => o.trim()) : SOCKET ? [] : null,
});
console.log(`Morituri server ${BUILD}, rules ${__RULES__}, ${SOCKET ?? `http://localhost:${port}`}`);
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, () => process.exit(0));
