/** Gives out the finished page, only for trying it at home and for tests. Online the web server does that. */
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8',
};
/** What public/couchgame.json will say once playing online is there for everybody */
export const OWN = { inputs: ['controller', 'keyboard', 'touch'], perDevice: 4 };

export function pageOf(folder: string): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const root = resolve(folder);
  return async (req, res) => {
    let path = '/';
    try { path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { /* the beginning, then */ }
    const file = join(root, path === '/' ? 'index.html' : path);
    const data = file.startsWith(root + sep) ? await readFile(file).catch(() => null) : null;
    if (!data) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(path === '/couchgame.json' ? withOwn(String(data)) : data);
  };
}
function withOwn(text: string): string {
  const description = JSON.parse(text) as { modes: object };
  return JSON.stringify({ ...description, modes: { ...description.modes, own: OWN } });
}
