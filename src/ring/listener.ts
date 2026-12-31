/**
 * Whether somebody listens. The page the game comes from may take notes: then it answers `GET /api/lab?game=morituri`, and may name other addresses for the packs of
 * sounds. The published game has nobody there, and everything stays in the browser. See "The ring" in docs/architecture.md.
 */
import type { PackName } from '../sound';

export const GAME = 'morituri';
export interface Lab {
  packs: Partial<Record<PackName, string>>;
  /** A phone can be the microphone */
  phone: boolean;
}
/** Milliseconds: nobody waits longer for it at the start */
const PATIENCE = 4000;

/** Only addresses of the same page: the answer decides where nothing is loaded from */
export function readLab(answer: unknown, origin: string): Lab | null {
  const { lab, packs, phone } = (answer ?? {}) as { lab?: unknown; packs?: Record<string, unknown>; phone?: unknown };
  if (lab !== 1) return null;
  const out: Lab = { packs: {}, phone: phone === true };
  for (const name of ['fight', 'ring'] as const) {
    const address = packs?.[name];
    if (typeof address !== 'string') continue;
    try { const url = new URL(address, origin); if (url.origin === origin) out.packs[name] = url.href; } catch { /* that is no address */ }
  }
  return out;
}
/** null: nobody is there. Whoever plays with `npm run dev` gets a page for every address, that is nobody either. */
export async function findLab(): Promise<Lab | null> {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), PATIENCE);
  try {
    const answer = await fetch(`/api/lab?game=${GAME}`, { cache: 'no-store', signal: stop.signal });
    return answer.ok && answer.headers.get('content-type')?.includes('json') ? readLab(await answer.json(), location.origin) : null;
  } catch { return null; } finally { clearTimeout(timer); }
}
