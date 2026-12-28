/** A pretended device for trying and measuring: sits down in a room, sends inputs 60 times in a second and listens. The messages are in src/net/messages.ts, the line is that of couchgames-sdk/net. The server always puts the inputs in order for it. */
import { Session } from 'couchgames-sdk/net';
import { WebSocket } from 'ws';

/** As pack() in src/net/stage.ts */
const pack = (x, y, buttons = 0) => [x, y, 0, 0].reduce((sum, v) => sum * 2048 + Math.trunc(v * 1000) + 1000, 0) * 64 + buttons;

export class Device {
  /** The tick of the newest order */
  tick = 0;
  /** Milliseconds there and back, over and over */
  trips = [];
  /** Milliseconds between two orders */
  gaps = [];
  people = [];
  refused = null;
  closed = null;
  bytes = 0;
  sums = new Map();
  #timers = [];
  #last = 0;
  #part = '';

  /** room: a name that only those know who shall meet there, 16 letters at least */
  constructor(address, { origin, version, room, name, seats = 1 }) {
    this.seats = Array.from({ length: seats }, (_, i) => ({ id: `${name}-${i}`, key: `key-${name}-${i}`, name: `${name}${i}`.slice(0, 40), color: `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}` }));
    this.session = new Session({ now: () => performance.now(), direct: null, server: (events) => {
      const ws = new WebSocket(address, { origin });
      ws.on('open', () => events.open());
      ws.on('message', (data, binary) => { this.bytes += data.length; events.message(binary ? new Uint8Array(data) : String(data)); });
      ws.on('error', (e) => { this.closed ??= e.message; });
      ws.on('close', (code) => { this.closed ??= String(code); events.closed(); });
      return { send: (data) => { if (ws.readyState === ws.OPEN) ws.send(data); }, close: () => ws.close(), backlog: 0 };
    } }, { build: version, into: { name: room } }, { message: (data) => this.#join(String(data)), ended: (why) => { this.refused = why; } });
    this.#timers.push(setInterval(() => this.session.turn(), 4));
    this.send({ t: 'hi', seats: this.seats, group: { revision: 0, people: [] } });
  }
  send(message, quick = false) { this.session.send(JSON.stringify(message), quick); }
  /** Bots for the free places up to fill */
  go(fill = 0) { this.send({ t: 'go', wish: { goal: { kind: 'fixed', rounds: 50 }, arenas: ['sands'], fill, grade: 'hard' } }); }
  /** Runs around and hits */
  play() {
    let n = 0;
    this.#timers.push(setInterval(() => {
      if (!this.tick) return;
      n++;
      this.send({ t: 'in', at: this.tick + 4, inputs: [this.seats.map((_, i) => pack(Math.cos(n / 40 + i * 2), Math.sin(n / 40 + i * 2), n % 40 < 5 ? 1 : 0))] }, true);
    }, 1000 / 60), setInterval(() => { if (this.session.way !== null) this.trips.push(this.session.way); }, 100));
  }
  end() { this.#timers.forEach(clearInterval); this.session.leave(); }

  /** Long messages come in parts, as in src/net/messages.ts */
  #join(text) {
    if (text.startsWith('{')) { this.#receive(JSON.parse(text)); return; }
    this.#part += text.slice(1);
    if (text.startsWith('+')) return;
    const whole = this.#part;
    this.#part = '';
    this.#receive(JSON.parse(whole));
  }
  #receive(message) {
    switch (message.t) {
      case 'no': this.refused = message.why; return;
      case 'have': this.send({ t: 'have', tick: 0, orders: [], at: 0, inputs: [] }); return;
      case 'room': this.people = message.people; return;
      case 'order': {
        const now = performance.now();
        if (this.#last) this.gaps.push(now - this.#last);
        this.#last = now;
        this.tick = message.tick;
        if (message.sum !== undefined) this.sums.set(message.tick, message.sum);
      }
    }
  }
}
export const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });
