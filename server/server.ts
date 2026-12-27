/** What the network needs: the socket for playing, the question whether somebody plays, and the page for whoever tries it on their own computer. */
import { rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { toServer, type ToDevice } from '../src/net/messages';
import type { Device } from '../src/net/room';
import { ARENAS } from '../src/sim';
import { pageOf } from './page';
import { Rooms } from './rooms';

const LONGEST = 16 * 1024;
/** A device sends about 60 in a second, more after a pause */
const MOST_MESSAGES = 400;
/** So many bytes wait for a device that does not take them: it is let go and comes back for the whole stage */
const MOST_WAITING = 512 * 1024;
const MOST_DEVICES = 200, MOST_ROOMS = 30;
/** Milliseconds: whoever has not said who they are by then, or does not answer any more, is let go */
const ALIVE = 10_000;

export interface ServerOptions {
  /** A Unix socket, or a port of this computer. 0: any that is free. */
  at: string | number;
  build: string;
  version: string;
  /** Pages that may connect. null: only the one with the same address. */
  origins: readonly string[] | null;
  /** The folder with the page, null: somebody else gives it out */
  page: string | null;
}
export interface Running { port: number; rooms: Rooms; close(): Promise<void> }

export async function startServer({ at, build, version, origins, page }: ServerOptions): Promise<Running> {
  const rooms = new Rooms({ version, most: MOST_ROOMS, now: () => performance.now() }), give = page === null ? null : pageOf(page);
  const http = createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true, build, playing: rooms.playing }));
      return;
    }
    if (give) void give(req, res); else res.writeHead(404).end();
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: LONGEST });
  http.on('upgrade', (req, socket, head) => {
    const { origin, host } = req.headers, fine = origins ? !!origin && origins.includes(origin) : !!origin && URL.canParse(origin) && new URL(origin).host === host;
    if (req.url?.split('?')[0] !== '/ws' || !fine || sockets.clients.size >= MOST_DEVICES) { socket.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => { talk(ws); });
  });

  // A whole room gets the same message, so it is written once
  let text = '', of: ToDevice | null = null;
  const textOf = (message: ToDevice): string => (message === of ? text : text = JSON.stringify(of = message));

  let timer: NodeJS.Timeout | null = null;
  const go = (): void => {
    const wait = rooms.pass();
    timer = wait === null ? null : setTimeout(go, wait);
  };
  function talk(ws: WebSocket): void {
    let many = 0, answered = true, known = false;
    const device: Device = {
      send(message) {
        if (ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > MOST_WAITING) { ws.terminate(); return; }
        ws.send(textOf(message));
      },
    };
    const second = setInterval(() => { many = 0; }, 1000), alive = setInterval(() => {
      if (!answered || !known) { ws.terminate(); return; }
      answered = false;
      ws.ping();
    }, ALIVE);
    ws.on('pong', () => { answered = true; });
    ws.on('message', (data, binary) => {
      const message = binary || ++many > MOST_MESSAGES ? null : toServer(String(data), arenas);
      if (!message) { ws.close(1008); return; }
      known = true;
      rooms.receive(device, message);
      if (!timer) go();
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { clearInterval(second); clearInterval(alive); rooms.close(device); });
  }

  if (typeof at === 'string') rmSync(at, { force: true }); // left over from the last run
  await listen(http, at);
  const address = http.address();
  return {
    port: typeof address === 'object' && address ? address.port : 0, rooms,
    async close() {
      if (timer) clearTimeout(timer);
      for (const ws of sockets.clients) ws.terminate();
      await new Promise<void>((done) => { http.close(() => done()); http.closeAllConnections(); });
    },
  };
}
const arenas = ARENAS.map((a) => a.id);
const listen = (http: Server, at: string | number): Promise<void> => new Promise((done, failed) => {
  http.once('error', failed);
  if (typeof at === 'string') http.listen(at, done); else http.listen(at, 'localhost', done);
});
