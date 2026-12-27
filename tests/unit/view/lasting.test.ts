import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Frame, World } from '../../../src/sim';
import type { View } from '../../../src/view';
import { lasting, type Health, type Trouble } from '../../../src/view/lasting';

interface Made { which: string; trouble: Trouble; began: number; shown: Frame[]; closed: boolean; breaks: boolean }
const made: Made[] = [];
/** Renderers that cannot be made at the moment */
let broken: string[] = [];
const make = (which: string, trouble: Trouble): Promise<View> => {
  if (broken.includes(which)) return Promise.reject(new Error('no device'));
  const m: Made = { which, trouble, began: 0, shown: [], closed: false, breaks: false };
  made.push(m);
  return Promise.resolve({
    ready: Promise.resolve(), now: { quality: 'high', calls: 0, triangles: 0, textures: 0, shapes: 0 }, spot: () => ({ x: 1, y: 1 }),
    loop() {}, close() { m.closed = true; }, begin() { m.began++; }, show(f: Frame) { if (m.breaks) throw new Error('no picture'); m.shown.push(f); },
  });
};
const last = (): Made => made[made.length - 1]!, soon = (): Promise<unknown> => vi.advanceTimersByTimeAsync(50);
const world = {} as World, frame = { world, events: [] } as unknown as Frame, death = { type: 'death', who: 1, by: 0, kind: 'sword', angle: 0, x: 1, y: 1 } as const;

beforeEach(() => {
  vi.useFakeTimers();
  made.length = 0;
  broken = [];
  vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => setTimeout(() => f(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  for (const kind of ['error', 'warn'] as const) vi.spyOn(console, kind).mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const open = async (which = ''): Promise<{ view: Awaited<ReturnType<typeof lasting>>; told: Health[] }> => {
  const view = await lasting(make, which), told: Health[] = [];
  view.turned = (state) => told.push(state);
  view.begin(world, []);
  return { view, told };
};

test('a lost device: the same renderer, then the older one, then nothing on this page', async () => {
  const { view, told } = await open();
  view.show({ ...frame, events: [death] });
  last().trouble.lost();
  await soon();
  expect(made.map((m) => [m.which, m.closed, m.began])).toEqual([['', true, 1], ['', false, 1]]);
  expect(told).toEqual(['lost', 'fine']);
  // Who had died before is told to the new one, once
  view.show(frame);
  view.show(frame);
  expect(last().shown.map((f) => f.events.length)).toEqual([1, 0]);
  last().trouble.lost();
  await soon();
  expect(view.which).toBe('old');
  expect(told[told.length - 1]).toBe('fine');
  last().trouble.lost();
  await soon();
  expect(told[told.length - 1]).toBe('failed');
  expect(made).toHaveLength(3);
});

test('a loss long after the last one begins with the same renderer again', async () => {
  const { view } = await open();
  for (let i = 0; i < 4; i++) { last().trouble.lost(); await vi.advanceTimersByTimeAsync(61_000); }
  expect(view.which).toBe('');
  expect(view.state).toBe('fine');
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
  expect((await lasting(make)).which).toBe('old');
  broken = ['', 'old'];
  expect((await lasting(make)).state).toBe('failed');
  broken = [];
  const never = lasting((which, trouble) => (which === 'old' ? make(which, trouble) : new Promise<View>(() => {})));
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
