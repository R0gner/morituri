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
  /** Of the audience all the time: the same with more excitement, and which one it belongs to */
  excited?: boolean;
  pair?: string;
  /** What somebody has called it */
  words?: string;
}
export interface Ready extends Clip { buffer: AudioBuffer }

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

export class Recordings {
  private readonly ready = new Map<Slot, Ready[]>();
  private readonly packs = new Map<PackName, Promise<boolean>>();
  /** By slot: ALL, one take, or nothing for the drawn sound */
  readonly chosen: Partial<Record<Slot, string>> = {};
  /** Milliseconds after the page was opened at which the first and the last one could be heard, for measuring */
  first = 0;
  last = 0;

  /** At the side: nothing waits for it. false: there are none, or this browser cannot read them, and everything stays drawn. */
  load(name: PackName): Promise<boolean> {
    const known = this.packs.get(name);
    if (known) return known;
    const url = urlOf(name), loading = url && typeof fetch === 'function' ? this.fetch(name, url).catch(() => false) : Promise.resolve(false);
    this.packs.set(name, loading);
    // What the line has lost is asked for again with the next round
    void loading.then((there) => { if (!there && url) this.packs.delete(name); });
    return loading;
  }
  private async fetch(name: PackName, url: string): Promise<boolean> {
    const answer = await fetch(url, { priority: 'low' } as RequestInit);
    if (!answer.ok) return false;
    // The short ones first: they are heard first, and are ready sooner
    const files = open(await answer.arrayBuffer()).sort((a, b) => a.clip.length - b.clip.length);
    for (const { clip, data } of files) {
      const buffer = await decode(data, clip.slot === 'crowdBed' ? LOOP_RATE : RATE);
      Object.assign(buffer, { of: `file:${clip.slot}` });
      this.add({ ...clip, buffer });
      if (name === 'fight') this.chosen[clip.slot] ??= ALL;
    }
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
