/** Finished sounds: the packs, a build with and without them, and when a blow is heard. */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { afterAll, expect, test } from 'vitest';
import { ARENAS, createWorld, emptyInput, numbers, stepWorld, WEAPONS, type GameEvent, type World } from '../../../src/sim';
import { Blows, type Piece } from '../../../src/sound/blows';
import { ALL, open, Recordings, type Clip, type Ready } from '../../../src/sound/files';
import { wrongWith } from '../../../tools/recorded.mjs';
import { ROOT } from '../../files';
import { FIGHT, packs, RING } from './made';

const ready = (clip: Partial<Clip>): Ready => ({ slot: 'blow', take: 'A', size: 0, from: 0, length: 0.5, db: -12, buffer: {} as AudioBuffer, ...clip });
const toBuffer = (b: Buffer): ArrayBuffer => Uint8Array.from(b).buffer;

test('a pack gives back what was put into it, and nothing if it is cut off', () => {
  const { ring, fight } = packs(), opened = open(toBuffer(ring));
  expect(opened.map(({ clip }) => clip.take)).toEqual(RING.map(({ clip }) => clip.take));
  expect(opened.every(({ data }, i) => Buffer.from(data).equals(RING[i]!.data))).toBe(true);
  expect(opened[0]!.clip.hitAt).toBe(0.1);
  expect(() => open(toBuffer(ring.subarray(0, -10)))).toThrow('cut off');
  // A loop is longer at both ends than it is heard, so that no codec is heard at its seam
  const loop = open(toBuffer(fight)).find(({ clip }) => clip.slot === 'crowdBed')!;
  expect(loop.clip.from).toBeCloseTo(0.2);
  expect(loop.data.byteLength).toBe(44 + Math.round((loop.clip.length + 0.4) * 24_000) * 2);
});

const folder = mkdtempSync(join(tmpdir(), 'morituri-sounds-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));
/** A page with nothing but the finished sounds */
async function built(): Promise<{ files: string[]; code: string }> {
  writeFileSync(join(folder, 'page.js'), `import { recordings } from ${JSON.stringify(join(ROOT, 'src/sound/files.ts'))}; globalThis.there = recordings;`);
  await build({ root: folder, configFile: false, logLevel: 'error', mode: 'production', build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0, rollupOptions: { input: join(folder, 'page.js') } } });
  const files = readdirSync(join(folder, 'dist/assets'));
  return { files, code: files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(folder, 'dist/assets', f), 'utf8')).join('\n') };
}
test('a build has them if they are there, and is fine without', async () => {
  const without = await built();
  expect(without.files.filter((f) => f.endsWith('.ogg'))).toEqual([]);
  mkdirSync(join(folder, 'sounds/morituri'), { recursive: true });
  for (const [name, data] of Object.entries(packs())) writeFileSync(join(folder, `sounds/morituri/${name}.ogg`), data);
  const { files, code } = await built(), sounds = files.filter((f) => f.endsWith('.ogg'));
  expect(sounds.map((f) => f.split('-')[0]).sort()).toEqual(['fight', 'ring']);
  for (const f of sounds) expect(code).toContain(f);
}, 30_000);

test('nothing is published when they are not complete', () => {
  const other = join(folder, 'other');
  expect(wrongWith(other)).toEqual(['index.json is missing']);
  mkdirSync(other);
  writeFileSync(join(other, 'index.json'), JSON.stringify({ packs: { fight: { hash: 'x' }, ring: { hash: 'y' } } }));
  writeFileSync(join(other, 'fight.ogg'), packs().fight);
  expect(wrongWith(other)).toEqual(['fight.ogg is not the one of index.json', 'ring.ogg is missing']);
});

test('nothing chosen is drawn, one take is that one, and all of them never repeat at once', () => {
  const files = new Recordings();
  for (const { clip } of FIGHT) files.add({ ...(clip as unknown as Clip), buffer: {} as AudioBuffer });
  expect(files.pick('killCheer')).toBeNull();
  files.chosen.killCheer = '2';
  expect(files.pick('killCheer')?.take).toBe('2');
  files.chosen.killCheer = ALL;
  for (let i = 0, last: Ready | null = null; i < 40; i++) { const next = files.pick('killCheer', last); expect(next).not.toBe(last); last = next; }
  // The calm and the excited one belong together, neither takes the place of the other
  files.chosen.crowdBed = '1';
  expect(files.of('crowdBed').map((c) => !!c.excited).sort()).toEqual([false, true]);
});

/** Somebody strikes, and the other one stands so far away */
function struck(far: number, shield: boolean, hitAt = 0.1, stops = false): { pieces: (Piece & { step: number; stopped?: number })[]; events: { event: GameEvent; step: number; own: boolean }[]; world: World } {
  const files = new Recordings(), blows = new Blows(files), world = createWorld({ arena: ARENAS[0]!.small, people: ['a', 'b', 'c'], seed: 1 }), [a, b] = world.fighters as [World['fighters'][0], World['fighters'][0]];
  files.add(ready({ hitAt }));
  files.add(ready({ slot: 'metalWood', take: 'H', hitAt: 0.01 }));
  Object.assign(files.chosen, { blow: 'A', metalWood: 'H' });
  world.phase = 'fight';
  Object.assign(a, { state: 'free', x: 6, y: 5, angle: 0, holds: [null, 'sword'] });
  Object.assign(b, { state: 'free', x: 6 + far, y: 5, angle: Math.PI, holds: [shield ? 'largeShield' : null, null], blocks: 9 });
  const pieces: (Piece & { step: number; stopped?: number })[] = [], events: { event: GameEvent; step: number; own: boolean }[] = [];
  let now = 0;
  for (let step = 0; step < 60; step++) {
    now = step;
    const play = (p: Piece): { stop(): void } => { const mine = { ...p, step } as Piece & { step: number; stopped?: number }; pieces.push(mine); return { stop: () => { mine.stopped = now; } }; };
    stepWorld(world, [{ ...emptyInput(), lookX: 1, strike: step === 30 }, { ...emptyInput(), lookX: -1, block: shield }, emptyInput()]);
    if (stops && step === 38) Object.assign(a, { state: 'stagger', time: 0, lasts: 0.3 });
    blows.next({ world }, play);
    for (const event of world.events) events.push({ event, step, own: blows.hears(event, world, play) });
  }
  return { pieces, events, world };
}

test('the air ends when the weapon arrives, and the hit begins where it lands', () => {
  const { pieces, events } = struck(1.2, false), [air, hit] = pieces, lands = 30 + Math.round(WEAPONS.sword.strike.windup * 60) + 2;
  expect(pieces).toHaveLength(2);
  expect(air!.step + air!.length * 60).toBeCloseTo(lands, -0.4);
  expect(air!.at + air!.length).toBeCloseTo(0.1, 5);
  expect(hit).toMatchObject({ at: 0.1, length: 0, level: 'killHit' });
  expect(events.filter((e) => e.own).map((e) => e.event.type)).toEqual(['swing', 'hit']);
});
test('whoever misses only hears the air, and a shield rings instead of the hit', () => {
  expect(struck(5, false).pieces.map((p) => p.level)).toEqual(['swing']);
  const { pieces } = struck(1.2, true);
  expect(pieces.map((p) => [p.clip.slot, p.level])).toEqual([['blow', 'swing'], ['metalWood', 'block']]);
});
test('more air than time begins in the middle, less than nothing leaves the swing to the drawn one', () => {
  const long = struck(5, false, 0.4).pieces[0]!;
  expect(long.at).toBeGreaterThan(0.15);
  expect(long.length).toBeLessThan(WEAPONS.sword.strike.windup + 3 * numbers.STEP);
  const none = struck(1.2, false, 0);
  expect(none.pieces.map((p) => p.level)).toEqual(['killHit']);
  expect(none.events.find((e) => e.event.type === 'swing')!.own).toBe(false);
});
test('a blow that is broken off goes silent', () => {
  const [air] = struck(1.2, false, 0.2, true).pieces;
  expect(air!.stopped).toBe(38);
});
