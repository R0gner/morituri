/**
 * What has gone wrong on this device, for somebody who cannot open the tools of the browser. Kept here for the last few pages, shown by
 * #lab=speed, copied by hand and sent nowhere.
 *
 * A page that hangs can say nothing any more. So while a round begins it writes down before each part of a picture what it is about to do.
 * The next page finds that, and knows where the one before it stopped.
 */
const KEPT = 'morituri-report', AT = 'morituri-at';
const PAGES = 3, NOTES = 30, LONG = 300;
/** So many pictures of a round are watched that closely: writing it down costs a little */
const CLOSELY = 240;
/** Seconds. Younger: another page is in the middle of it. Older: another evening. */
const FRESH = 3, OLD = 12 * 3600;
const STOPPED = 'The page before this one stopped at:';

interface Page { day: string; notes: string[] }
/** quick: the pictures before it came quickly, so this is not just a slow device */
interface Step { at: number; what: string; way: string; quick: boolean }
const QUICK = 250;
let pages: Page[] = [], begun = 0, left = 0, way = '', listens = false;
let shaders: { what: string; ms: number }[] = [], shadersDone = 0, last = 0, quick = false;

const read = <T>(name: string): T | null => { try { return JSON.parse(localStorage.getItem(name) ?? 'null') as T | null; } catch { return null; } };
const write = (name: string, value: unknown): void => { try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* then only until this page is gone */ } };
const forget = (): void => { try { localStorage.removeItem(AT); } catch { /* there was nothing */ } };

/** One line, with the time since the page began */
export function note(text: string): void {
  const page = pages[pages.length - 1], line = text.slice(0, LONG);
  if (!page || page.notes.length >= NOTES || page.notes.some((n) => n.endsWith(` s: ${line}`))) return;
  page.notes.push(`${((performance.now() - begun) / 1000).toFixed(1)} s: ${line}`);
  write(KEPT, pages);
}
/** Which way to the chip is in use */
export function drawsWith(now: string): void { way = now; }
/** For the next pictures it is written down what they do */
export function closely(pictures = CLOSELY): void { left = pictures; }
/** Before each part of a picture. The last one is `null`: it is over. */
export function doing(what: string | null): void {
  // Phones take a page in the background away without a word
  if (left <= 0 || globalThis.document?.hidden) return;
  if (what === null) { const now = performance.now(); quick = now - last < QUICK; last = now; }
  if (what === null && --left === 0) { forget(); return; }
  write(AT, { at: Date.now(), what: what ?? 'between two pictures', way, quick } satisfies Step);
}
/** A shader is made, and took so long */
export function made(what: string, ms: number): void { shadersDone++; shaders.push({ what, ms }); }
/** Grows as long as something gets done */
export const madeSoFar = (): number => shadersDone;
/** Those since the last time, the slowest by name */
export function noteShaders(when: string): void {
  const all = shaders.sort((a, b) => b.ms - a.ms);
  shaders = [];
  if (all.length) note(`${when}: ${all.length} shaders, the slowest ${all.slice(0, 5).map(({ what, ms }) => `${what} ${Math.round(ms)} ms`).join(', ')}`);
}
const words = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** As early as possible. The way to the chip on which the page before this one hung while it drew, if it did. Where pictures are slow anyway
 * somebody may only have lost patience: there it counts from the second time on. */
export function beginReport(): string | null {
  begun = performance.now();
  pages = [...(read<Page[]>(KEPT) ?? []), { day: new Date().toISOString().slice(0, 16), notes: [] }].slice(-PAGES);
  const step = read<Step>(AT), age = step ? (Date.now() - step.at) / 1000 : 0, hung = !!step && age > FRESH && age < OLD, again = pages.some((p) => p.notes.some((n) => n.includes(STOPPED)));
  if (hung || age >= OLD) forget();
  if (hung) note(`${STOPPED} ${step.what}, ${step.way || 'no renderer yet'}`);
  if (!listens) {
    listens = true;
    addEventListener('error', (e) => note(`Error: ${e.message} (${(e.filename ?? '').split('/').pop()}:${e.lineno})`));
    addEventListener('unhandledrejection', (e) => note(`Error in a promise: ${words(e.reason)}`));
    for (const kind of ['error', 'warn'] as const) {
      const own = console[kind].bind(console);
      console[kind] = (...all: unknown[]) => { own(...all); note(`${kind}: ${all.map(words).join(' ')}`); };
    }
    // Whoever closes a page has not been hung by it
    addEventListener('pagehide', () => { if (left > 0) forget(); });
    globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden && left > 0) forget(); });
  }
  return hung && (step.quick || again) && step.way && !step.what.startsWith('no picture:') ? step.way : null;
}
/** Everything, the newest page last */
export const reported = (): string => pages.filter((p) => p.notes.length).map((p) => [p.day, ...p.notes.map((n) => `  ${n}`)].join('\n')).join('\n');
