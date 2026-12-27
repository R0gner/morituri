// Builds models with Blender: npm run art -- sword axe, or without a name all of them.
// --quick leaves out the previews. Blender is looked for in BLENDER, then in the path.
import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { packFile } from './pack.mjs';

const art = import.meta.dirname;
const blender = process.env.BLENDER ?? 'blender';
const args = process.argv.slice(2);
const names = args.filter((arg) => !arg.startsWith('--'));
const env = { ...process.env, ...(args.includes('--quick') ? { PREVIEW: '0' } : {}) };

const scripts = readdirSync(art, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== 'previews' && entry.name !== '__pycache__')
  .flatMap((entry) => readdirSync(join(art, entry.name))
    .filter((file) => file.endsWith('.py'))
    .map((file) => ({ name: file.slice(0, -3), path: join(art, entry.name, file) })));

const unknown = names.filter((name) => !scripts.some((script) => script.name === name));
if (unknown.length) {
  console.error(`No script for ${unknown.join(', ')}. There are: ${scripts.map((script) => script.name).join(', ')}`);
  process.exit(1);
}

// a script that begins with _ is a tool and only runs when it is named
const wanted = scripts.filter(({ name }) => (names.length ? names.includes(name) : !name.startsWith('_')));
setPriority(constants.priority.PRIORITY_LOW);       // the children inherit it

/** Whatever has just been written is made smaller */
const MODELS = join(art, '..', 'public', 'models'), began = Date.now();
function packAll() {
  for (const file of readdirSync(MODELS, { recursive: true })) if (file.endsWith('.glb') && statSync(join(MODELS, file)).mtimeMs >= began) {
    const said = packFile(join(MODELS, file));
    if (said) console.log(said);
  }
}

let failed = 0;
for (const { name, path } of wanted) {
  const run = spawnSync(blender, ['-b', '-t', '4', '--python-exit-code', '1', '-P', path], { env, encoding: 'utf8' });
  if (run.error) {
    console.error(`Blender does not start (${run.error.message}). Set BLENDER to where it is.`);
    process.exit(1);
  }
  const lines = `${run.stdout}\n${run.stderr}`.split('\n');
  console.log(lines.filter((line) => /^(MODEL|PICTURE|WRONG)/.test(line)).join('\n'));
  if (run.status === 0) { packAll(); continue; }
  failed += 1;
  console.error(`${name} failed\n${lines.slice(-25).join('\n')}`);
}
process.exit(failed ? 1 : 0);
