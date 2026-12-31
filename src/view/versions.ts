/**
 * Several versions of a model, to be compared in #lab: public/models/versions/<name>/<version>.glb, found by themselves.
 * From above the game never takes one: whatever has been chosen moves to public/models/<name>.glb, and its folder here goes.
 * `near`, and A, B and C of the gladiator, are for a camera that is close (near.ts). The lab begins with those, since one looks closely there.
 */
import { anotherShape } from './fighter/model';
import { another } from './models';
import { FIGURE } from './near';

const FILES = import.meta.glob<string>('/public/models/versions/*/*.glb', { query: '?url', import: 'default', eager: true });
/** The names of the versions by the name of the model */
export function sortedOut(paths: readonly string[]): ReadonlyMap<string, readonly string[]> {
  const all = new Map<string, string[]>();
  for (const path of [...paths].sort()) {
    const [, name, version] = /\/([^/]+)\/([^/]+)\.glb$/.exec(path)!;
    all.set(name!, [...(all.get(name!) ?? []), version!]);
  }
  return all;
}
export const versions = sortedOut(Object.keys(FILES));

/** What the lab shows if nobody has chosen */
export const firstOf = (name: string): string | null => (name === 'fighter' ? FIGURE : versions.get(name)?.includes('near') ? 'near' : null);
/** What could be drawn from above instead of that of the game */
export const fromAbove = (name: string): readonly string[] => (versions.get(name) ?? []).filter((v) => v !== 'near' && !/^[A-C]$/.test(v));

const taken = new Map<string, string | null>();
/** null: the one of the game */
export const takenOf = (name: string): string | null => taken.get(name) ?? null;
/** What has been chosen, or what it begins with */
export const staysWith = (name: string): string | null => (taken.has(name) ? takenOf(name) : firstOf(name));
let last: Promise<unknown> = Promise.resolve();
/** Whatever is made from now on has this version. One after the other, so the last one counts however long each takes. */
export function take(name: string, wanted: string | null): Promise<unknown> {
  const version = wanted && versions.get(name)?.includes(wanted) ? wanted : null;
  const same = version === takenOf(name);
  // Chosen, even if it was that already: from now on it stays
  if (wanted || !same) taken.set(name, version);
  if (same) return last;
  const file = version ? FILES[`/public/models/versions/${name}/${version}.glb`]! : null;
  return (last = last.then(() => (name === 'fighter' ? anotherShape(file) : another(name, file))));
}
