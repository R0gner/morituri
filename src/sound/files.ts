/**
 * Finished sounds that take the place of drawn ones. They may be part of the game but not lie in a public repository, so they are only there
 * where publish.yml or somebody with access has put them into sounds/morituri/ (tools/recorded.mjs). Everywhere else, and until they are
 * loaded, everything is drawn as ever.
 */

/** Places for a sound: a blow with a blade, metal on a shield, the audience at a kill, what is mixed into that at random, at the end, and all the time */
export const SLOTS = ['blow', 'metalWood', 'killCheer', 'killLayer', 'winCheer', 'crowdBed'] as const;
export type Slot = (typeof SLOTS)[number];
export type PackName = 'fight' | 'ring';

export interface Clip {
  slot: Slot;
  take: string;
  /** Bytes in the pack */
  size: number;
  /** Seconds: where it begins in its file, and how long it is */
  from: number;
  length: number;
  /** How loud it is: its loudest moment, of a loop all of it */
  db: number;
  /** Seconds at which the blow lands: before that it is only air */
  hitAt?: number;
  /** Of the audience all the time: the same take with more excitement, just as long */
  excited?: boolean;
  /** What somebody has called it */
  words?: string;
}
export interface Ready extends Clip { buffer: AudioBuffer; /** Where it came from */ pack?: PackName }

/** Everything there is takes turns */
export const ALL = '*';
/** The audience can do with less, and its loops are long */
const LOOP_RATE = 24_000, RATE = 48_000;

const BUILT = import.meta.glob<string>('/sounds/morituri/*.ogg', { query: '?url', import: 'default', eager: true });
/** Where the packs are. A test says it itself, whatever lies on its machine. */
function urlOf(name: PackName): string | undefined {
  if (import.meta.env.MODE === 'test') return (globalThis as { recordedSounds?: Partial<Record<PackName, string>> }).recordedSounds?.[name];
  return BUILT[`/sounds/morituri/${name}.ogg`];
}

/** A pack: the length of its list in four bytes, the list, the files one after the other */
export function open(pack: ArrayBuffer): { clip: Clip; data: ArrayBuffer }[] {
  const length = new DataView(pack).getUint32(0, true), list = JSON.parse(new TextDecoder().decode(new Uint8Array(pack, 4, length))) as Clip[];
  let at = 4 + length;
  return list.map((clip) => {
    if (at + clip.size > pack.byteLength) throw new Error('cut off');
    const data = pack.slice(at, at + clip.size);
    at += clip.size;
    return { clip, data };
  });
}

async function decode(data: ArrayBuffer, rate: number): Promise<AudioBuffer> {
  // Old Safaris only know the usual rates
  try { return await new OfflineAudioContext(1, 1, rate).decodeAudioData(data.slice(0)); } catch (e) { if (rate === RATE) throw e; }
  return new OfflineAudioContext(1, 1, RATE).decodeAudioData(data.slice(0));
}

/** As tools/recorded.mjs works it out. Without https no browser does that. */
async function hashOf(data: ArrayBuffer): Promise<string | null> {
  try { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data), 0, 8), (b) => b.toString(16).padStart(2, '0')).join(''); } catch { return null; }
}

export class Recordings {
  private readonly ready = new Map<Slot, Ready[]>();
  private readonly packs = new Map<PackName, Promise<boolean>>();
  /** What was loaded last, so that nothing is fetched twice */
  private readonly loaded: Partial<Record<PackName, string>> = {};
  /** Other addresses for the packs than those of the build. Only the ring (#lab=ring) sets them. */
  readonly addresses: Partial<Record<PackName, string>> = {};
  /** Somebody wants to know what is heard: the ring. take: '' for the drawn sound. */
  heard: ((slot: Slot, take: string) => void) | null = null;
  /** Of each pack what index.json calls its hash. Only worked out if somebody has set heard. */
  readonly hashes: Partial<Record<PackName, string>> = {};
  /** By slot: ALL, one take, or nothing for the drawn sound */
  readonly chosen: Partial<Record<Slot, string>> = {};
  /** Milliseconds after the page was opened at which the first and the last one could be heard, for measuring */
  first = 0;
  last = 0;

  /** At the side: nothing waits for it. false: there are none, or this browser cannot read them, and everything stays drawn. */
  load(name: PackName): Promise<boolean> {
    const known = this.packs.get(name);
    if (known) return known;
    const url = this.addresses[name] ?? urlOf(name), loading = url && typeof fetch === 'function' ? this.fetch(name, url).catch(() => false) : Promise.resolve(false);
    this.packs.set(name, loading);
    // What the line has lost is asked for again with the next round
    void loading.then((there) => { if (!there && url) this.packs.delete(name); });
    return loading;
  }
  /** The packs at the addresses as they are now, in place of what is there. What is heard goes on until then. false: nothing is different. */
  async renew(): Promise<boolean> {
    const names = (Object.keys(this.addresses) as PackName[]).filter((name) => this.addresses[name] !== this.loaded[name]);
    const there = await Promise.all(names.map((name) => { this.packs.delete(name); return this.load(name); }));
    if (there.includes(false)) throw new Error('not loaded');
    return names.length > 0;
  }
  private async fetch(name: PackName, url: string): Promise<boolean> {
    const answer = await fetch(url, { priority: 'low' } as RequestInit);
    if (!answer.ok) return false;
    // The short ones first: they are heard first, and are ready sooner
    const data = await answer.arrayBuffer(), files = open(data).sort((a, b) => a.clip.length - b.clip.length), mine = new Set<AudioBuffer>();
    if (this.heard) void hashOf(data).then((hash) => { if (hash) this.hashes[name] = hash; });
    for (const { clip, data } of files) {
      const buffer = await decode(data, clip.slot === 'crowdBed' ? LOOP_RATE : RATE);
      Object.assign(buffer, { of: `file:${clip.slot}` });
      this.add({ ...clip, buffer, pack: name });
      mine.add(buffer);
      if (name === 'fight') this.chosen[clip.slot] ??= ALL;
    }
    // What this pack had before and has no more
    for (const [slot, all] of this.ready) this.ready.set(slot, all.filter((c) => c.pack !== name || mine.has(c.buffer)));
    this.loaded[name] = url;
    return true;
  }
  add(clip: Ready): void {
    const all = this.ready.get(clip.slot) ?? [];
    this.ready.set(clip.slot, [...all.filter((c) => c.take !== clip.take || !!c.excited !== !!clip.excited), clip].sort((a, b) => a.take.localeCompare(b.take, 'en', { numeric: true })));
    this.first ||= performance.now();
    this.last = performance.now();
  }
  /** Everything there is for a slot */
  all(slot: Slot): readonly Ready[] { return this.ready.get(slot) ?? []; }
  /** What may be heard there now. Empty: the drawn sound. */
  of(slot: Slot): readonly Ready[] {
    const take = this.chosen[slot], all = this.all(slot);
    if (!take) return [];
    return take === ALL ? all : all.filter((c) => c.take === take);
  }
  has(slot: Slot): boolean { return this.of(slot).length > 0; }
  /** One of them, not the last one again */
  pick(slot: Slot, last?: Ready | null, chance = Math.random()): Ready | null {
    const all = this.of(slot), others = all.length > 1 ? all.filter((c) => c !== last) : all;
    return others[Math.floor(chance * others.length) % Math.max(1, others.length)] ?? null;
  }
}

/** Those of this page */
export const recordings = new Recordings();
/** From how loud it is to how loud it should be */
export const gainTo = (clip: Clip, db: number): number => Math.min(4, 10 ** ((db - clip.db) / 20));
