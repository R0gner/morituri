/**
 * A picture that comes back. The graphics device can get lost at any time: the driver starts anew, the computer slept, another program
 * took it down. Then everything the chip had is gone and has to be made again, at once and in another way than the one that was lost: a second loss within
 * two minutes, and Chrome refuses every 3D picture of this address until they are over. Nothing on the page can shorten that, not even
 * loading it again, so it is tried again and again until there is one (docs/picture.md).
 */
import type { Frame, GameEvent, Person, World } from '../sim';
import type { View } from './index';

/** lost: is being made anew, nothing is seen. waits: the browser refuses it for now. failed: longer than any browser refuses it. It is still tried in both. */
export type Health = 'fine' | 'lost' | 'waits' | 'failed';
/** What a view tells about its device. lost: it is gone. wrong: it did not like something, once. */
export interface Trouble { lost(): void; wrong(): void }
/** What the browser draws with below the renderer */
export type Way = 'webgpu' | 'webgl';
/** The renderer to go on with after this one was lost, as in ?renderer= */
export type Instead = (lost: Way) => Promise<string>;
export type Make = (which: string, trouble: Trouble) => Promise<View>;

export interface LastingView extends Omit<View, 'close'> {
  readonly state: Health;
  /** Which renderer it is now, as in ?renderer= */
  readonly which: string;
  /** What was lost last */
  readonly lost: Way | null;
  turned: (state: Health) => void;
}

/** Seconds: a second loss of the same one within the first is one too many, a device that is not there after the second does not come, and shaders
 * that are not ready after the third are made with the picture */
const AGAIN = 60, STARTS = 12, WARMS = 30;
/** Seconds: it is tried again every so often, for this long, and after that every so often. Chrome refuses for 120. */
const TRIES = 10, REFUSED = 150, LATER = 30;
/** So many pictures with an error, one after the other, are no picture any more */
const ERRORS = 10;

/** before: what this device has lost earlier today, on another page */
export async function lasting(make: Make, instead: Instead, which = '', before: Way | null = null): Promise<LastingView> {
  const first = which;
  let lost = before;
  let view: View | null = null, state: Health = 'fine', wrong = false, bad = 0, back = -Infinity;
  let loop: ((now: number) => void) | null = null, own = 0;
  let round: { world: World; people: readonly Person[]; deaths: GameEvent[] } | null = null, retell = false;

  /** Until there is a renderer with its own loop */
  const alone = (now: number): void => { own = requestAnimationFrame(alone); loop?.(now); };
  const turn = (next: Health): void => { state = next; out.turned(next); };

  /** One try. null: it did not work. */
  const start = async (): Promise<View | null> => {
    let made: View | null = null, over = false, gone = (): void => {};
    const fails = new Promise<null>((done) => { gone = () => { over = true; done(null); }; setTimeout(() => { if (!made) gone(); }, STARTS * 1000); });
    const trouble: Trouble = { lost() { if (made && made === view) lose(); else gone(); }, wrong() { if (made && made === view) wrong = true; } };
    const tried = make(which, trouble).then((v) => (made = v), (e: unknown) => { console.warn('No picture:', e); return null; });
    await Promise.race([tried, fails]);
    // Too late, or lost before anybody had it
    if (over) void tried.then((v) => v?.close());
    return over ? null : made;
  };

  const build = async (tries: readonly string[]): Promise<boolean> => {
    for (const next of tries) {
      which = next;
      const made = await start();
      if (!made) continue;
      view = made;
      bad = 0;
      wrong = false;
      try { if (round) { view.begin(round.world, round.people); retell = true; } } catch (e) { console.error(e); made.close(); view = null; continue; }
      cancelAnimationFrame(own);
      own = 0;
      view.loop(loop);
      // Lost while its shaders are made counts as well
      if (state !== 'fine') back = performance.now();
      return true;
    }
    return false;
  };
  /** There is a view again: until its shaders are made nothing is seen */
  const comes = async (): Promise<void> => {
    const now = view;
    if (!now) return;
    await Promise.race([now.ready, new Promise((done) => setTimeout(done, WARMS * 1000))]);
    if (view !== now) return;
    back = performance.now();
    turn('fine');
  };
  const wait = async (): Promise<void> => {
    const since = performance.now();
    turn('waits');
    for (let long = false; ; long = performance.now() - since > REFUSED * 1000) {
      if (long && state !== 'failed') turn('failed');
      await new Promise((done) => setTimeout(done, (long ? LATER : TRIES) * 1000));
      // Asked every time: while the browser refuses there is no WebGPU either. What was lost comes again only when nothing else does.
      const next = lost ? await instead(lost) : 'old';
      if (await build(long && first !== next ? [next, first] : [next])) return comes();
    }
  };
  const lose = (): void => {
    if (!view) return;
    const old = view, again = performance.now() - back < AGAIN * 1000;
    view = null;
    lost = old.way;
    old.close();
    if (loop && !own) own = requestAnimationFrame(alone);
    turn('lost');
    const was = which;
    void instead(old.way).then((next) => build(next === was && again ? [] : [next])).then((there) => (there ? comes() : wait()));
  };

  const out: LastingView = {
    turned() {},
    get state() { return state; },
    get which() { return which; },
    get lost() { return lost; },
    get way() { return view?.way ?? 'webgl'; },
    get ready() { return view?.ready ?? Promise.resolve(); },
    get now() { return view?.now ?? { quality: 'low', calls: 0, triangles: 0, textures: 0, shapes: 0 }; },
    loop(picture) {
      loop = picture;
      if (view) { view.loop(picture); return; }
      cancelAnimationFrame(own);
      own = picture ? requestAnimationFrame(alone) : 0;
    },
    spot: (x, y, height) => view?.spot(x, y, height) ?? { x: -999, y: -999 },
    place: (x, y, height) => view?.place(x, y, height) ?? null,
    begin(world, people) {
      round = { world, people, deaths: [] };
      retell = false;
      if (!view) return;
      try { view.begin(world, people); } catch (e) { console.error(e); lose(); }
    },
    show(frame: Frame) {
      const now = view, before = retell && now ? round?.deaths.slice() ?? [] : [];
      for (const e of frame.events) if (e.type === 'death') round?.deaths.push(e);
      if (!now) return;
      // Whoever lies there already lies in blood again, and the last kill is seen from close by
      retell = false;
      try { now.show(before.length ? { ...frame, events: [...before, ...frame.events] } : frame); } catch (e) {
        if (!bad) console.error(e);
        wrong = true;
      }
      bad = wrong ? bad + 1 : 0;
      wrong = false;
      if (bad >= ERRORS) lose();
    },
  };
  if (!await build(which === 'old' ? ['old'] : [which, 'old'])) void wait();
  return out;
}
