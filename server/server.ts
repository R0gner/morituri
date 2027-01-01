/** What the network needs: the socket for playing, the question whether somebody plays, and the page for whoever tries it on their own computer. Rooms, places and limits are those of couchgames-sdk/net. */
import { rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { maxPayload, serve, type IceServer, type Rooms } from 'couchgames-sdk/net/server';
import { WebSocketServer } from 'ws';
import { rules } from '../src/online';
import { pageOf } from './page';

const MOST_ROOMS = 30, MOST_DEVICES = 200;
/** Of these from one address, which a whole household or a class can share */
const MOST_PER_ADDRESS = 40;
/** Milliseconds: so long a place is kept for a device that is gone, and a room for everybody */
const KEEP = 120_000;

export interface ServerOptions {
  /** A Unix socket, or a port of this computer. 0: any that is free. */
  at: string | number;
  build: string;
  /** Of the rules: only pages with the same ones can compute the same */
  version: string;
  /** Pages that may connect. null: only the one with the same address. */
  origins: readonly string[] | null;
  /** The folder with the page, null: somebody else gives it out */
  page: string | null;
  /** Optional ICE servers (e.g. self-hosted STUN) advertised to joining clients */
  iceServers?: readonly IceServer[];
}
export interface Running { port: number; rooms: Rooms; close(): Promise<void> }

export async function startServer({ at, build, version, origins, page, iceServers }: ServerOptions): Promise<Running> {
  const serving = serve(rules, { build: version, rooms: MOST_ROOMS, connections: MOST_DEVICES, perAddress: MOST_PER_ADDRESS, iceServers, numbers: { keep: KEEP, empty: KEEP } }), give = page === null ? null : pageOf(page);
  const http = createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true, build, playing: serving.health().playing }));
      return;
    }
    if (give) void give(req, res); else res.writeHead(404).end();
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload, perMessageDeflate: false });
  // Whoever asks may be gone before the answer is written, and an error that nobody listens to ends everything
  http.on('clientError', (_, socket) => { refuse(socket, '400 Bad Request'); });
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const { origin, host } = req.headers, fine = !!origin && (origins ? origins.includes(origin) : URL.canParse(origin) && new URL(origin).host === host);
    if (req.url?.split('?')[0] !== '/ws' || !fine) { refuse(socket, '403 Forbidden'); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => serving.connect(ws, seen(req)));
  });

  if (typeof at === 'string') rmSync(at, { force: true }); // left over from the last run
  await listen(http, at);
  const address = http.address();
  return {
    port: typeof address === 'object' && address ? address.port : 0, rooms: serving.rooms,
    async close() {
      serving.stop();
      for (const ws of sockets.clients) ws.terminate();
      await new Promise<void>((done) => { http.close(() => done()); http.closeAllConnections(); });
    },
  };
}
/** The web server in front writes the address it sees as the last one. Whatever stands before that anybody can have made up. */
function seen(req: IncomingMessage): IncomingMessage {
  const { headers } = req, from = headers['x-forwarded-for'];
  if (from) headers['x-forwarded-for'] = String(from).split(',').pop()!.trim();
  return req;
}
/** With a word if there is still somebody to hear it. Not for ever: the other side may never hang up. */
function refuse(socket: Duplex, why: string): void {
  socket.on('error', () => socket.destroy());
  if (!socket.writable) { socket.destroy(); return; }
  socket.end(`HTTP/1.1 ${why}\r\nConnection: close\r\n\r\n`);
  setTimeout(() => socket.destroy(), 1000).unref();
}
const listen = (http: Server, at: string | number): Promise<void> => new Promise((done, failed) => {
  http.once('error', failed);
  http.on('error', (e) => console.error('The server', e));
  if (typeof at === 'string') http.listen(at, done); else http.listen(at, 'localhost', done);
});
