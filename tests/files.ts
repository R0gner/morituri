/** The files of the game, for tests that look at the code itself. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

/** All files in a folder, by their path in the repository */
export const filesIn = (folder: string, ending: RegExp): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && ending.test(f.name))
    .map((f) => relative(ROOT, join(f.parentPath, f.name)));
