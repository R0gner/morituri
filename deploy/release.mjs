/** node deploy/release.mjs <commit> <build>: makes release/ out of dist/ and dist-server/, in the form in which the home server takes it. */
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { rulesNow } from '../tools/rules.mjs';

const [, , commit, build] = process.argv;
if (!commit || !build) throw new Error('node deploy/release.mjs <commit> <build>');
const ROOT = join(import.meta.dirname, '..'), WEB = join(ROOT, 'release/web');
rmSync(join(ROOT, 'release'), { recursive: true, force: true });
mkdirSync(WEB, { recursive: true });
cpSync(join(ROOT, 'dist'), WEB, { recursive: true });

const files = () => readdirSync(WEB, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => statSync(join(WEB, f)).isFile());
const hash = (f) => createHash('sha256').update(readFileSync(join(WEB, f))).digest('hex');

// public/ gets copied without a hash. What the game loads with its hash (deploy/README.md) does not have to be there a second time.
const hashed = new Set(files().filter((f) => f.startsWith('assets/')).map(hash));
for (const f of files().filter((f) => f.startsWith('models/') && hashed.has(hash(f)))) rmSync(join(WEB, f));
const plain = files().filter((f) => f.startsWith('models/'));
if (plain.length) console.log(`::notice::Without a hash, so either unused or changed below the feet of whoever plays: ${plain.join(', ')}. See deploy/README.md`);

// The home server refuses everything else. Better to hear of it here.
const TYPES = new Set(['.html', '.js', '.css', '.svg', '.png', '.jpg', '.webp', '.json', '.wasm', '.woff2', '.txt', '.mp3', '.ogg', '.glb']);
const wrong = files().filter((f) => !TYPES.has(extname(f)) || !f.split('/').every((part) => /^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part)));
if (wrong.length) throw new Error(`The home server does not take these files (ending or name): ${wrong.join(', ')}`);
const deep = files().filter((f) => /^assets\/.*\//.test(f));
if (deep.length) throw new Error(`assets/ has to be flat: ${deep.join(', ')}`);
const size = files().reduce((sum, f) => sum + statSync(join(WEB, f)).size, 0) / 1e6;
if (size > 75) throw new Error(`${size.toFixed(0)} MB are too much, the home server takes 80 (30 as a zip)`);

writeFileSync(join(WEB, 'version.json'), `${JSON.stringify({ build, commit })}\n`);
const server = readFileSync(join(ROOT, 'dist-server/server.mjs'), 'utf8'), parts = server.split('__BUILD__');
if (parts.length !== 2) throw new Error(`__BUILD__ has to be in the server once, it is there ${parts.length - 1} times`);
writeFileSync(join(ROOT, 'release/server.mjs'), parts.join(build));

// Page and server can only play together with the same rules
const rules = rulesNow();
if (!server.includes(rules)) throw new Error(`dist-server/ was built with other rules than ${rules}`);
if (!files().some((f) => /^assets\/.*\.js$/.test(f) && readFileSync(join(WEB, f), 'utf8').includes(rules))) throw new Error(`dist/ was built with other rules than ${rules}`);
console.log(`release/: ${files().length} files, ${size.toFixed(1)} MB`);
