/**
 * The server of the site. For now the game is only a page, whose files the web server in front of it gives out, so this one just
 * says which build is online. Once there is playing online, a real one takes its place. What it has to keep:
 * - It is one file without node_modules and listens on the Unix socket SOCKET. The container has no network.
 * - `/healthz` answers `{ build, playing }`. A new version only goes online while playing is 0. build is the one in version.json.
 * - Browsers reach it at `/ws` (allowed pages: ORIGINS), everything else are files.
 */
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';

const BUILD = '__BUILD__'; // deploy/release.mjs puts it in
const SOCKET = process.env.SOCKET;
const http = createServer((req, res) => {
  if (req.url !== '/healthz') { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true, build: BUILD, playing: 0 }));
});
if (SOCKET) rmSync(SOCKET, { force: true }); // left over from the last run
http.listen(SOCKET ?? 8090, () => console.log(`Morituri server ${BUILD}`));
process.on('SIGTERM', () => process.exit(0));
