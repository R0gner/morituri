/**
 * Finished sounds that may be part of the game but not lie in a public repository, see "Finished sounds" in docs/architecture.md.
 *
 *   npm run recorded -- <folder> [--blow K] [--metalWood H]   packs a folder of WAV files with its index.json into sounds/morituri/, which Git ignores.
 *                                                             The letters are the variants that are heard in the fight. Without them it stays the drawn sound, and all are only in the ring (#lab=ring).
 *   npm run recorded -- --check                               whether what lies there is complete. For publish.yml, which needs no ffmpeg this way.
 *
 * Two files come out of it, both a list and behind it one Opus file after the other: fight.ogg for every fight, and ring.ogg, which is only loaded there.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureBuffer } from '../src/sound/measure.ts';

export const FOLDER = fileURLToPath(new URL('../sounds/morituri', import.meta.url));
export const PACKS = ['fight', 'ring'];
/** Kilobits per second for each channel, by slot. The audience is far away, and a blow is short. */
const RATES = { blow: 96, metalWood: 96, killCheer: 72, killLayer: 64, winCheer: 64, crowdBed: 48 };
/** These are chosen by ear in the ring, all others belong to every fight */
const CHOSEN = ['blow', 'metalWood'];
/** Seconds that a loop is longer at both ends: whatever a codec does there is not heard */
const AROUND = 0.2;

const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 16);

/** 16 bit PCM, as the packs come */
export function readWav(data) {
  if (data.toString('latin1', 0, 4) !== 'RIFF' || data.toString('latin1', 8, 12) !== 'WAVE') throw new Error('not a WAV file');
  let rate = 0, channels = 0;
  for (let at = 12; at + 8 <= data.length;) {
    const name = data.toString('latin1', at, at + 4), size = data.readUInt32LE(at + 4), from = at + 8;
    if (name === 'fmt ') {
      channels = data.readUInt16LE(from + 2);
      rate = data.readUInt32LE(from + 4);
      if (data.readUInt16LE(from + 14) !== 16) throw new Error('only 16 bits');
    }
    if (name === 'data') {
      const count = Math.floor(Math.min(size, data.length - from) / 2 / channels);
      return { rate, parts: Array.from({ length: channels }, (_, c) => Float32Array.from({ length: count }, (_, i) => data.readInt16LE(from + (i * channels + c) * 2) / 32768)) };
    }
    at = from + size + (size % 2);
  }
  throw new Error('no sound in it');
}
export function writeWav({ rate, parts }) {
  const channels = parts.length, count = parts[0].length, out = Buffer.alloc(44 + count * channels * 2);
  out.write('RIFF', 0); out.writeUInt32LE(out.length - 8, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); out.writeUInt16LE(channels, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * channels * 2, 28); out.writeUInt16LE(channels * 2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(count * channels * 2, 40);
  parts.forEach((part, c) => part.forEach((v, i) => out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + (i * channels + c) * 2)));
  return out;
}

const opus = (wav, rate) => execFileSync('ffmpeg', ['-v', 'error', '-i', 'pipe:0', '-map_metadata', '-1', '-c:a', 'libopus', '-b:a', `${rate}k`, '-f', 'ogg', 'pipe:1'], { input: wav, maxBuffer: 1e8 });

/** One line of the list, and its file. pair: a calm loop and an excited one that go on beside each other are one take. encode: null leaves the WAV as it is, for tests on machines without ffmpeg. */
export function clipOf({ slot, take, hitAt, world, words, pair, mood }, wav, encode = opus) {
  const { rate, parts } = readWav(wav), length = parts[0].length / rate, loop = slot === 'crowdBed', more = loop ? Math.min(parts[0].length, Math.round(AROUND * rate)) : 0;
  // A loop is heard for as long as it lasts, everything else for its loudest moment
  const loud = parts.map((p) => (loop ? 10 * Math.log10(p.reduce((sum, v) => sum + v * v, 0) / p.length + 1e-12) : measureBuffer(p, rate).loudnessDb));
  const longer = more ? parts.map((p) => Float32Array.from([...p.slice(-more), ...p, ...p.slice(0, more)])) : parts;
  const file = more || encode ? writeWav({ rate, parts: longer }) : wav, data = encode ? encode(file, (RATES[slot] ?? 96) * parts.length) : file;
  const text = words ?? world;
  return { data, clip: { slot, take: String(pair ?? take), size: data.length, from: more / rate, length, db: Math.round(Math.max(...loud) * 10) / 10, ...(hitAt > 0 && { hitAt }), ...(mood === 'excited' && { excited: true }), ...(text && { words: text }) } };
}
/** What open() in src/sound/files.ts reads: the length of the list in four bytes, the list, the files */
export function pack(clips) {
  const list = Buffer.from(JSON.stringify(clips.map(({ clip }) => clip))), length = Buffer.alloc(4);
  length.writeUInt32LE(list.length);
  return Buffer.concat([length, list, ...clips.map(({ data }) => data)]);
}

/** What is wrong with the folder, in words. Empty: nothing. */
export function wrongWith(folder = FOLDER) {
  if (!existsSync(join(folder, 'index.json'))) return ['index.json is missing'];
  const { packs } = JSON.parse(readFileSync(join(folder, 'index.json'), 'utf8'));
  return PACKS.flatMap((name) => {
    const file = join(folder, `${name}.ogg`);
    if (!existsSync(file)) return [`${name}.ogg is missing`];
    return hash(readFileSync(file)) === packs?.[name]?.hash ? [] : [`${name}.ogg is not the one of index.json`];
  });
}

function main(args) {
  if (args.includes('--check')) {
    const wrong = wrongWith();
    if (wrong.length) { console.error(`The finished sounds in sounds/morituri: ${wrong.join(', ')}`); process.exit(1); }
    const { packs, chosen } = JSON.parse(readFileSync(join(FOLDER, 'index.json'), 'utf8'));
    console.log(PACKS.map((name) => `${name}: ${packs[name].count} sounds, ${Math.round(packs[name].size / 1000)} KB`).join('; '), `; in the fight ${CHOSEN.map((slot) => `${slot} ${chosen[slot] ?? 'drawn'}`).join(', ')}`);
    return;
  }
  const said = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1]; };
  const from = args[0]?.startsWith('--') ? null : args[0];
  if (!from) { console.error('npm run recorded -- <folder> [--blow K] [--metalWood H], or --check'); process.exit(1); }
  const chosen = Object.fromEntries(CHOSEN.map((slot) => [slot, said(slot)]).filter(([, take]) => take)), { files } = JSON.parse(readFileSync(join(resolve(from), 'index.json'), 'utf8'));
  for (const [slot, take] of Object.entries(chosen)) if (!files.some((f) => f.slot === slot && String(f.take) === take)) throw new Error(`There is no ${slot} ${take}`);
  const all = files.filter((f) => f.slot in RATES).map((f) => ({ fight: !CHOSEN.includes(f.slot) || String(f.take) === chosen[f.slot], ...clipOf(f, readFileSync(join(resolve(from), f.file))) }));
  mkdirSync(FOLDER, { recursive: true });
  const packs = {};
  for (const name of PACKS) {
    const mine = all.filter((c) => c.fight === (name === 'fight')), data = pack(mine);
    writeFileSync(join(FOLDER, `${name}.ogg`), data);
    packs[name] = { count: mine.length, size: data.length, hash: hash(data) };
  }
  const where = files.map(({ slot, take, source, licence, author, link, title }) => ({ slot, take, source, licence, author, link, title }));
  writeFileSync(join(FOLDER, 'index.json'), `${JSON.stringify({ packs, chosen, files: where }, null, 1)}\n`);
  main(['--check']);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
