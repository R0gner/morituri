/**
 * Several versions of a model, to be compared in #lab: public/models/versions/<name>/<version>.glb, found by themselves.
 * The game never takes one. Whatever has been chosen moves to public/models/<name>.glb, and its folder here goes.
 */
import { anotherShape } from './fighter/model';
import { another } from './models';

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

const taken = new Map<string, string | null>();
/** null: the one of the game */
export const takenOf = (name: string): string | null => taken.get(name) ?? null;
let last: Promise<unknown> = Promise.resolve();
/** Whatever is made from now on has this version. One after the other, so the last one counts however long each takes. */
export function take(name: string, wanted: string | null): Promise<unknown> {
  const version = wanted && versions.get(name)?.includes(wanted) ? wanted : null;
  if (version === takenOf(name)) return last;
  taken.set(name, version);
  const file = version ? FILES[`/public/models/versions/${name}/${version}.glb`]! : null;
  return (last = last.then(() => (name === 'fighter' ? anotherShape(file) : another(name, file))));
}
