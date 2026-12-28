/** One word for the rules as they are now. Two devices can only play together with the same ones: every step is computed on each of them. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function rulesNow(root = join(import.meta.dirname, '..')) {
  const hash = createHash('sha256');
  for (const folder of ['src/sim', 'src/net']) {
    for (const f of readdirSync(join(root, folder), { recursive: true }).map(String).filter((f) => f.endsWith('.ts')).sort()) hash.update(f.replaceAll('\\', '/')).update(readFileSync(join(root, folder, f)));
  }
  // Page and server have to speak the same on the line as well
  hash.update(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).dependencies['couchgames-sdk']);
  return hash.digest('hex').slice(0, 12);
}
