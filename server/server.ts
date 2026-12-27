/** What the network needs: the socket for playing, the question whether somebody plays, and the page for whoever tries it on their own computer. */
import { rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { toServer, type Hi, type ToDevice, type ToServer } from '../src/net/messages';
import { ARENAS } from '../src/sim';
import { addressOf } from './address';
import { pageOf } from './page';
import { Rooms, type Visitor } from './rooms';

const LONGEST = 16 * 1024;
/** A device sends about 60 in a second, more after a pause */
const MOST_MESSAGES = 400;
/** Who sits there changes this often in a second at most. Of more than that only the newest counts, a moment later. */
const MOST_HI = 8;
/** So many bytes wait for a device that does not take them: it is let go and comes back for the whole stage */
const MOST_WAITING = 512 * 1024;
const MOST_DEVICES = 200, MOST_ROOMS = 30, MOST_OPEN = 20;
/** Of these from one address, which a whole household or a class can share */
const MOST_PER_ADDRESS = 40;
/** Milliseconds: whoever does not answer any more is let go */
const ALIVE = 10_000;
/** Seconds: whoever is in no room for so long is let go */
const OUTSIDE = 5;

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
  const rooms = new Rooms({ version, most: MOST_ROOMS, mostOpen: MOST_OPEN, now: () => performance.now() }), give = page === null ? null : pageOf(page);
  /** Connections by address */
  const from = new Map<string, number>();
  const http = createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ok: true, build, playing: rooms.playing }));
      return;
    }
    if (give) void give(req, res); else res.writeHead(404).end();
  });
  const sockets = new WebSocketServer({ noServer: true, maxPayload: LONGEST });
  // Whoever asks may be gone before the answer is written, and an error that nobody listens to ends everything
  http.on('clientError', (_, socket) => { refuse(socket, '400 Bad Request'); });
  http.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const { origin, host } = req.headers, address = typeof at === 'string' ? addressOf(req) : null, many = address === null ? 0 : from.get(address) ?? 0, fine = origins ? !!origin && origins.includes(origin) : !!origin && URL.canParse(origin) && new URL(origin).host === host;
    if (req.url?.split('?')[0] !== '/ws' || !fine || sockets.clients.size >= MOST_DEVICES || many >= MOST_PER_ADDRESS) { refuse(socket, '403 Forbidden'); return; }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      if (address !== null) {
        from.set(address, many + 1);
        ws.on('close', () => { const left = from.get(address)! - 1; if (left) from.set(address, left); else from.delete(address); });
      }
      talk(ws, address);
    });
  });

  // A whole room gets the same message, so it is written once
  let text = '', of: ToDevice | null = null;
  const textOf = (message: ToDevice): string => (message === of ? text : text = JSON.stringify(of = message));

  let timer: NodeJS.Timeout | null = null;
  const go = (): void => {
    const wait = rooms.pass();
    timer = wait === null ? null : setTimeout(go, wait);
  };
  function talk(ws: WebSocket, address: string | null): void {
    let many = 0, his = 0, answered = true, outside = 0, later: Hi | null = null, sits = '';
    const device: Visitor = {
      address,
      send(message) {
        if (ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > MOST_WAITING) { ws.terminate(); return; }
        ws.send(textOf(message));
      },
    };
    const take = (message: ToServer): void => {
      if (message.t === 'hi') { later = null; sits = seatsOf(message); }
      if (!rooms.receive(device, message)) { ws.close(1008); return; }
      if (!timer) go();
    };
    const second = setInterval(() => {
      many = his = 0;
      if (later) take(later);
      outside = rooms.has(device) ? 0 : outside + 1;
      if (outside >= OUTSIDE) ws.terminate();
    }, 1000), alive = setInterval(() => {
      if (!answered) { ws.terminate(); return; }
      answered = false;
      ws.ping();
    }, ALIVE);
    ws.on('pong', () => { answered = true; });
    ws.on('message', (data, binary) => {
      const message = binary || ++many > MOST_MESSAGES ? null : toServer(String(data), arenas);
      if (!message) { ws.close(1008); return; }
      if (message.t === 'hi' && ++his > MOST_HI) { later = message; return; }
      // Whose inputs these are is only said by the one that waits
      if (message.t === 'in' && later && seatsOf(later) !== sits) return;
      take(message);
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
const seatsOf = ({ seats }: Hi): string => JSON.stringify(seats.map((s) => s.id));
const arenas = ARENAS.map((a) => a.id);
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
