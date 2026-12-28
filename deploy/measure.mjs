/** node deploy/measure.mjs [address] [rooms] [devices per room] [seats per device] [seconds] [bots up to]: how long the way there and back is while a match is going on. */
import { rulesNow } from '../tools/rules.mjs';
import { Device, sleep } from './device.mjs';

const [address = 'wss://morituri.maxkroner.de/ws', rooms = '1', devices = '4', seats = '2', seconds = '20', fill = '0'] = process.argv.slice(2);
// The rules that are online, not those of this folder: VERSION=...
const version = process.env['VERSION'] ?? rulesNow(), origin = new URL(address).origin.replace(/^ws/, 'http'), run = Math.random().toString(36).slice(2, 8);
const all = Array.from({ length: Number(rooms) }, (_, r) => Array.from({ length: Number(devices) }, (_, d) => new Device(address, { origin, version, room: `measure-of-the-line-${run}-${r}`, name: `m${r}d${d}`, seats: Number(seats) })));
await sleep(1500);
const wrong = all.flat().find((d) => d.refused || d.closed || !d.tick);
if (wrong) { console.log(`Not in: ${wrong.refused ?? wrong.closed ?? 'no answer'}`); process.exit(1); }
for (const room of all) { room[0].go(Number(fill)); room.forEach((d) => d.play()); }
await sleep(1000);
for (const d of all.flat()) { d.trips.length = d.gaps.length = 0; d.bytes = 0; }
console.log('measuring');
await sleep(Number(seconds) * 1000);
const at = (list, q) => list.sort((a, b) => a - b)[Math.floor(list.length * q)]?.toFixed(1), trips = all.flat().flatMap((d) => d.trips), gaps = all.flat().flatMap((d) => d.gaps);
console.log(JSON.stringify({
  rooms: all.length, people: all[0][0].people.length, trips: trips.length, middle: at(trips, 0.5), p95: at(trips, 0.95), p99: at(trips, 0.99), most: Math.max(...trips).toFixed(1),
  orders: { perSecond: (gaps.length / all.flat().length / Number(seconds)).toFixed(1), gap95: at(gaps, 0.95), gap99: at(gaps, 0.99) }, kBPerSecond: (all[0][0].bytes / 1000 / Number(seconds)).toFixed(1), lost: all.flat().filter((d) => d.closed).length,
}));
all.flat().forEach((d) => d.end());
await sleep(200);
process.exit(0);
