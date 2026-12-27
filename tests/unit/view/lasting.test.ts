import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Frame, World } from '../../../src/sim';
import type { View } from '../../../src/view';
import { made as shaderMade } from '../../../src/report';
import { lasting, type Health, type Instead, type Trouble } from '../../../src/view/lasting';

interface Made { which: string; trouble: Trouble; began: number; shown: Frame[]; closed: boolean; breaks: boolean }
const made: Made[] = [];
/** Renderers that cannot be made at the moment */
let broken: string[] = [];
const make = (which: string, trouble: Trouble): Promise<View> => {
  if (broken.includes(which)) return Promise.reject(new Error('no device'));
  const m: Made = { which, trouble, began: 0, shown: [], closed: false, breaks: false };
  made.push(m);
  return Promise.resolve({
    way: gpu && !which ? 'webgpu' : 'webgl', ready: Promise.resolve(), now: { quality: 'high', calls: 0, triangles: 0, textures: 0, shapes: 0 }, spot: () => ({ x: 1, y: 1 }), place: () => ({ x: 2, y: 2 }),
    loop() {}, close() { m.closed = true; }, begin() { m.began++; }, show(f: Frame) { if (m.breaks) throw new Error('no picture'); m.shown.push(f); },
  });
};
/** A browser without WebGPU, or one that has it */
let gpu = false;
const instead: Instead = (lost) => Promise.resolve(lost === 'webgl' && gpu ? '' : 'old');
const last = (): Made => made[made.length - 1]!, soon = (): Promise<unknown> => vi.advanceTimersByTimeAsync(50);
const world = {} as World, frame = { world, events: [] } as unknown as Frame, death = { type: 'death', who: 1, by: 0, kind: 'sword', angle: 0, x: 1, y: 1 } as const;

beforeEach(() => {
  vi.useFakeTimers();
  made.length = 0;
  broken = [];
  gpu = false;
  vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => setTimeout(() => f(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  for (const kind of ['error', 'warn'] as const) vi.spyOn(console, kind).mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const open = async (which = ''): Promise<{ view: Awaited<ReturnType<typeof lasting>>; told: Health[] }> => {
  const view = await lasting(make, instead, which), told: Health[] = [];
  view.turned = (state) => told.push(state);
  view.begin(world, []);
  await soon();
  told.length = 0;
  return { view, told };
};

test('without WebGPU: at once with the older renderer, and again and again when the browser refuses it', async () => {
  const { view, told } = await open();
  view.show({ ...frame, events: [death] });
  last().trouble.lost();
  await soon();
  expect(made.map((m) => [m.which, m.closed, m.began])).toEqual([['', true, 1], ['old', false, 1]]);
  expect(told).toEqual(['lost', 'fine']);
  // Who had died before is told to the new one, once
  view.show(frame);
  view.show(frame);
  expect(last().shown.map((f) => f.events.length)).toEqual([1, 0]);
  // The second loss: Chrome refuses everything for two minutes
  broken = ['', 'old'];
  last().trouble.lost();
  await vi.advanceTimersByTimeAsync(119_000);
  expect(told.slice(2)).toEqual(['lost', 'waits']);
  broken = [];
  await vi.advanceTimersByTimeAsync(11_000);
  expect(told.slice(4)).toEqual(['fine']);
  expect(view.which).toBe('old');
  view.show(frame);
  expect(last().shown).toHaveLength(1);
});

test('longer than any browser refuses it: says so once, goes on trying, and takes the first renderer when the older one never comes', async () => {
  const { view, told } = await open();
  broken = ['', 'old'];
  last().trouble.lost();
  await vi.advanceTimersByTimeAsync(400_000);
  expect(told).toEqual(['lost', 'waits', 'failed']);
  broken = ['old'];
  await vi.advanceTimersByTimeAsync(31_000);
  expect([view.which, view.state]).toEqual(['', 'fine']);
});

test('no picture from the beginning, and one a little later', async () => {
  broken = ['', 'old'];
  const view = await lasting(make, instead);
  expect(view.state).toBe('waits');
  view.begin(world, []);
  broken = [];
  await vi.advanceTimersByTimeAsync(11_000);
  expect([view.state, last().began]).toEqual(['fine', 1]);
});

test('with WebGPU: from one way to the chip to the other and back', async () => {
  gpu = true;
  const { view } = await open();
  last().trouble.lost();
  await soon();
  expect([view.lost, view.which, view.way]).toEqual(['webgpu', 'old', 'webgl']);
  last().trouble.lost();
  await soon();
  expect([view.lost, view.which, view.way]).toEqual(['webgl', '', 'webgpu']);
});

test('a new page while the browser still refuses: what was lost before is not the first one it takes', async () => {
  broken = ['', 'old'];
  const view = await lasting(make, instead, 'old', 'webgl');
  gpu = true;
  broken = [];
  await vi.advanceTimersByTimeAsync(11_000);
  expect([view.state, view.way]).toEqual(['fine', 'webgpu']);
});

test('the older one that is lost at once, over and over, is not made without a pause', async () => {
  await open('old');
  for (let i = 0; i < 100; i++) { last().trouble.lost(); await soon(); }
  expect(made.length).toBeLessThan(5);
});

test('the older one that is lost for the first time comes back at once, however soon after the start', async () => {
  const { told } = await open('old');
  last().trouble.lost();
  await soon();
  expect(told).toEqual(['lost', 'fine']);
  // Only the next one within a minute is the second
  last().trouble.lost();
  await soon();
  expect(told.slice(2)).toEqual(['lost', 'waits']);
});

test('ten pictures in a row with an error count as lost, nine do not', async () => {
  const { view, told } = await open();
  last().breaks = true;
  for (let i = 0; i < 9; i++) view.show(frame);
  last().breaks = false;
  view.show(frame);
  last().breaks = true;
  for (let i = 0; i < 9; i++) view.show(frame);
  expect(told).toEqual([]);
  view.show(frame);
  await soon();
  expect(told).toEqual(['lost', 'fine']);
  // Errors that only the device tells
  for (let i = 0; i < 10; i++) { last().trouble.wrong(); view.show(frame); }
  await soon();
  expect(view.which).toBe('old');
});

test('a renderer that cannot be made, and a device that never comes', async () => {
  broken = [''];
  expect((await lasting(make, instead)).which).toBe('old');
  broken = ['', 'old'];
  expect((await lasting(make, instead)).state).toBe('waits');
  broken = [];
  const never = lasting((which, trouble) => (which === 'old' ? make(which, trouble) : new Promise<View>(() => {})), instead);
  await vi.advanceTimersByTimeAsync(13_000);
  expect((await never).which).toBe('old');
});

test('somebody still gets their pictures while there is no renderer', async () => {
  const { view } = await open();
  let pictures = 0;
  broken = ['', 'old'];
  view.loop(() => pictures++);
  last().trouble.lost();
  await vi.advanceTimersByTimeAsync(200);
  expect(pictures).toBeGreaterThan(5);
  expect(view.spot(1, 1).x).toBeLessThan(0);
});

/** Its shaders get done, or never do */
const slowly = (done: (which: string) => Promise<void>) => (which: string, trouble: Trouble): Promise<View> => make(which, trouble).then((v) => ({ ...v, ready: done(which) }));

test('the fight waits until the picture is made, and shaders that never get done are left for the older renderer', async () => {
  const view = await lasting(slowly((which) => (which === 'old' ? Promise.resolve() : new Promise(() => {}))), instead), told: Health[] = [];
  view.turned = (state) => told.push(state);
  view.begin(world, []);
  await vi.advanceTimersByTimeAsync(40_000);
  expect([view.state, view.which, told]).toEqual(['makes', '', []]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect([view.state, view.which, told]).toEqual(['fine', 'old', ['lost', 'fine']]);
});

test('a slow device that gets one shader after the other done is left alone, and so is a renderer that somebody chose', async () => {
  const never = slowly(() => new Promise(() => {})), slow = await lasting(never, instead), wanted = await lasting(never, instead, 'webgl', null, true);
  for (let i = 0; i < 10; i++) { shaderMade('a shader', 30_000); await vi.advanceTimersByTimeAsync(30_000); }
  expect([slow.which, slow.state]).toEqual(['', 'makes']);
  await vi.advanceTimersByTimeAsync(100_000);
  expect([slow.which, wanted.which, wanted.state]).toEqual(['old', 'webgl', 'makes']);
});

test('if none of them gets done it waits for the last one, however long that takes', async () => {
  let done = (): void => {};
  const view = await lasting(slowly((which) => new Promise((ready) => { if (which === 'old') done = ready; })), instead);
  await vi.advanceTimersByTimeAsync(600_000);
  expect([made.length, view.which, view.state]).toEqual([2, 'old', 'lost']);
  done();
  await soon();
  expect(view.state).toBe('fine');
});

test('no pictures although the page goes on: another renderer, but not while somebody looks at something else', async () => {
  const page = { hidden: false, focus: false, hasFocus: () => page.focus };
  vi.stubGlobal('document', page);
  const { view } = await open();
  view.loop(() => {});
  await vi.advanceTimersByTimeAsync(60_000);
  expect(view.which).toBe('');
  page.focus = true;
  await vi.advanceTimersByTimeAsync(35_000);
  expect(view.which).toBe('old');
});
