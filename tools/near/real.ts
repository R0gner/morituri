/**
 * A round of bots in the picture of the game itself, up to the last kill and the winner: whether the fine gladiators (src/view/near.ts)
 * come in the background, are there when the camera goes down, and carry what the round has left on them. tools/near/real.mjs opens it.
 */
import { Game } from '../../src/game';
import { withBots } from '../../src/people';
import type { GameEvent, Part } from '../../src/sim';
import { createView, settings } from '../../src/view';
import { Near } from '../../src/view/near';
import { GRADES, Watch } from '../../src/view/settings';

interface Wish { near: boolean; blood: boolean; seed: number; count: number; renderer?: string }
/** One picture for each of the browser: the bones are only sent once for it */
const turn = (): Promise<unknown> => new Promise((done) => requestAnimationFrame(done));
// Here the processor draws. Whatever it takes, it is the picture of the best quality that is looked at.
Watch.prototype.next = () => settings.quality;
let near: Near | null = null;
const next = Near.prototype.next;
Near.prototype.next = function (...all) { near = this; next.apply(this, all); };
// How long everything takes to be fetched and taken apart, and the longest time nothing else could happen meanwhile
const loading = { ms: 0, longest: 0 }, loader = Near.prototype as unknown as { load(): Promise<void> }, load = loader.load;
loader.load = async function (this: Near) {
  const from = performance.now(), count = (all: readonly PerformanceEntry[]): void => { for (const e of all) loading.longest = Math.max(loading.longest, Math.round(e.duration)); }, seen = new PerformanceObserver((all) => count(all.getEntries()));
  seen.observe({ type: 'longtask' });
  await load.call(this);
  loading.ms = Math.round(performance.now() - from);
  await new Promise((done) => setTimeout(done, 0));
  count(seen.takeRecords());
  seen.disconnect();
};
const state = (): string => (near as unknown as { state: string } | null)?.state ?? 'none';

const place = document.body.appendChild(document.createElement('div'));
const size = (width: number, height: number): void => { Object.assign(place.style, { position: 'relative', overflow: 'hidden', width: `${width}px`, height: `${height}px` }); };
const startOf = (game: Game, { seed, count }: Wish): void => game.start({ goal: { kind: 'first', rounds: 99 }, arenas: ['sands'], seed }, withBots([], count), 'middle');
let game: Game, steps = 0, end = 0;

async function begin(wish: Wish): Promise<object> {
  Object.assign(settings, { blood: wish.blood, shake: false, quality: 'high' });
  Object.assign(GRADES.high, { near: wish.near });
  // Without a picture first: after how many steps is it over?
  const told: GameEvent[] = [], ears: Part = { name: 'ears', begin() {}, show({ events }) { told.push(...events); } };
  const blind = new Game({ parts: [ears], read: () => new Map() });
  startOf(blind, wish);
  while (blind.world!.phase !== 'over' && end < 9000) { blind.step(); end++; }
  const kills = told.filter((e) => e.type === 'death').length;
  size(160, 90);
  const view = await createView(place, wish.renderer, null), from = performance.now(), took: Record<string, number> = {};
  game = new Game({ parts: [view], read: () => new Map() });
  startOf(game, wish);
  let done = false;
  void view.ready.then(() => { done = true; });
  const long: string[] = [];
  for (let i = 0; i < 900 && !(done && (!wish.near || near?.ready([]) )); i++) {
    const at = performance.now(), before = state();
    game.paused = true;
    game.picture(1 / 60);
    if (done && performance.now() - at > 400) long.push(`${before} ${Math.round(performance.now() - at)}`);
    if (state() !== before) took[state()] = Math.round(performance.now() - from);
    await turn();
  }
  // One picture for each of them
  for (let i = 0; i < wish.count * 2 + 2; i++) { game.picture(1 / 60); await turn(); }
  game.paused = false;
  return { end, kills, state: state(), took, loading, long, ...view.now };
}
/** On to so many seconds after the end, or before it, in pictures of so many steps */
async function go(to: number, each: number, width: number, height: number): Promise<object> {
  size(160, 90);
  const goal = end + Math.round(to * 60);
  while (steps < goal) {
    const n = Math.min(each, goal - steps);
    steps += n;
    if (steps === goal) size(width, height);
    if (to <= 0) game.step(n);
    else { game.auto = true; game.picture(n / 60); }
    await turn();
  }
  await turn();
  await turn();
  return { steps, phase: game.world!.phase, close: (near as unknown as { seen: boolean } | null)?.seen };
}
Object.assign(window, { begin, go });
