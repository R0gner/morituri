/** A pretended device for trying and measuring: sits down in a room, sends inputs 60 times in a second and listens. The messages are in src/net/messages.ts. */
import { WebSocket } from 'ws';

/** As pack() in src/net/stage.ts */
const pack = (x, y, buttons = 0) => [x, y, 0, 0].reduce((sum, v) => sum * 2048 + Math.trunc(v * 1000) + 1000, 0) * 64 + buttons;

export class Device {
  /** The tick of the newest order */
  tick = 0;
  /** Milliseconds there and back */
  trips = [];
  /** Milliseconds between two orders */
  gaps = [];
  people = [];
  refused = null;
  closed = null;
  bytes = 0;
  sums = new Map();
  #sent = new Map();
  #timers = [];
  #last = 0;

  constructor(address, { origin, version, room, name, seats = 1 }) {
    this.seats = Array.from({ length: seats }, (_, i) => ({ id: `${name}-${i}`, key: `key-${name}-${i}`, name: `${name}${i}`.slice(0, 40), color: `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}` }));
    this.socket = new WebSocket(address, { origin });
    this.socket.on('open', () => this.send({ t: 'hi', version, room, seats: this.seats, group: { revision: 0, people: [] } }));
    this.socket.on('message', (data) => { this.bytes += data.length; this.#receive(JSON.parse(String(data))); });
    this.socket.on('error', (e) => { this.closed ??= e.message; });
    this.socket.on('close', (code) => { this.closed ??= String(code); });
  }
  send(message) { if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }
  /** Bots for the free places up to fill */
  go(fill = 0) { this.send({ t: 'go', wish: { goal: { kind: 'fixed', rounds: 50 }, arenas: ['sands'], fill, grade: 'hard' } }); }
  /** Runs around and hits */
  play() {
    let n = 0;
    this.#timers.push(setInterval(() => {
      if (!this.tick) return;
      n++;
      this.send({ t: 'in', at: this.tick + 4, inputs: [this.seats.map((_, i) => pack(Math.cos(n / 40 + i * 2), Math.sin(n / 40 + i * 2), n % 40 < 5 ? 1 : 0))] });
    }, 1000 / 60), setInterval(() => {
      this.#sent.set(n, performance.now());
      this.send({ t: 'ping', n });
    }, 100));
  }
  end() { this.#timers.forEach(clearInterval); this.socket.close(); }

  #receive(message) {
    switch (message.t) {
      case 'no': this.refused = message.why; return;
      case 'room': this.people = message.people; return;
      case 'order': {
        const now = performance.now();
        if (this.#last) this.gaps.push(now - this.#last);
        this.#last = now;
        this.tick = message.tick;
        if (message.sum !== undefined) this.sums.set(message.tick, message.sum);
        return;
      }
      case 'pong': {
        const at = this.#sent.get(message.n);
        if (at !== undefined) this.trips.push(performance.now() - at);
        this.#sent.delete(message.n);
      }
    }
  }
}
export const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
