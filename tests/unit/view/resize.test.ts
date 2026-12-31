/**
 * Resizing never flashes black and never stretches the picture: the canvas, the camera and the frame come from one measurement,
 * and the drawing buffer is only resized right before drawing in the same step, also after full screen, zoom, pixel ratio changes
 * and turning a phone (#82).
 */
import type { PerspectiveCamera } from 'three/webgpu';
import { afterEach, expect, test, vi } from 'vitest';
import { arenaOf, createWorld, remember, type Frame, type Person } from '../../../src/sim';
import { createView, settings, type Quality } from '../../../src/view';
import { browser } from '../../../tools/check/pretended';

interface Step { kind: 'pixelRatio'; ratio: number }
interface Sized { kind: 'size'; width: number; height: number }
interface Drawn { kind: 'render'; aspect: number; projRatio: number }
type Call = Step | Sized | Drawn;

const calls = vi.hoisted((): Call[] => []);

vi.mock('../../../src/view/renderer', () => ({
  createRenderer: async (canvas: HTMLCanvasElement) => {
    let pixelRatio = 1;
    return {
      info: { render: {}, memory: {} },
      setPixelRatio(r: number) { pixelRatio = r; calls.push({ kind: 'pixelRatio', ratio: r }); },
      setSize(w: number, h: number) {
        canvas.width = Math.floor(w * pixelRatio);
        canvas.height = Math.floor(h * pixelRatio);
        calls.push({ kind: 'size', width: w, height: h });
      },
      setRenderTarget() {},
      compileAsync: async () => {},
      render(_scene: unknown, camera: PerspectiveCamera) {
        const e = camera.projectionMatrix.elements;
        calls.push({ kind: 'render', aspect: camera.aspect, projRatio: e[5]! / e[0]! });
      },
      setAnimationLoop() {},
      dispose() {},
    };
  },
  wayOf: () => 'webgl',
  instead: async () => '',
  readable() {},
}));
vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), ...(await import('../../../tools/check/pretended')).model }));

const flush = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

afterEach(() => {
  calls.length = 0;
  settings.quality = 'high';
  vi.unstubAllGlobals();
});

test('never resizes the buffer outside drawing and keeps circle, camera matrix and canvas aspect equal across many changes', async () => {
  browser();
  let rect = { left: 0, top: 0, width: 1920, height: 1080 };
  let canvas: HTMLCanvasElement | null = null;
  const place = {
    get clientWidth() { return Math.round(rect.width); },
    get clientHeight() { return Math.round(rect.height); },
    getBoundingClientRect: () => rect,
    replaceChildren(el: HTMLCanvasElement) { canvas = el; },
  } as unknown as HTMLElement;

  const view = await createView(place, '', null);
  const people: Person[] = [{ id: 'a', name: 'A', color: '#d8402f', bot: false }, { id: 'b', name: 'B', color: '#2f6fd8', bot: true }];
  let world = createWorld({ arena: arenaOf('sands', 2), people: ['a', 'b'], seed: 1 });
  const frameOf = (): Frame => ({ world, before: remember(world), blend: 1, slow: 1, seconds: 1 / 60, events: [] });

  view.begin(world, people);
  // begin() must never clear the drawing buffer by calling setSize outside show()
  expect(calls.filter((c) => c.kind === 'size')).toEqual([]);

  // Warm up shaders so show() actually renders
  for (let i = 0; i < 6; i++) {
    view.show(frameOf());
    await flush();
  }
  expect(calls.some((c) => c.kind === 'render')).toBe(true);
  expect(canvas).not.toBeNull();

  const cases: readonly { name: string; rect: typeof rect; dpr: number; arena?: string; quality?: Quality }[] = [
    { name: 'desktop 16:9', rect: { left: 0, top: 0, width: 1920, height: 1080 }, dpr: 1 },
    { name: 'ultrawide 32:9', rect: { left: 0, top: 0, width: 3840, height: 1080 }, dpr: 1 },
    { name: 'narrow 4:3', rect: { left: 0, top: 0, width: 1024, height: 768 }, dpr: 1 },
    { name: 'hidpi screen only dpr', rect: { left: 0, top: 0, width: 1024, height: 768 }, dpr: 2 },
    { name: 'fractional dpr 1.25', rect: { left: 0, top: 0, width: 1024, height: 768 }, dpr: 1.25 },
    { name: 'browser zoom 125%', rect: { left: 0, top: 0, width: 1535.4, height: 863.6 }, dpr: 1.25 },
    { name: 'browser zoom 110%', rect: { left: 0, top: 0, width: 1163.6, height: 654.5 }, dpr: 1.1 },
    { name: 'phone portrait', rect: { left: 0, top: 0, width: 390, height: 844 }, dpr: 3 },
    { name: 'phone landscape turned', rect: { left: 0, top: 0, width: 844, height: 390 }, dpr: 3 },
    { name: 'fullscreen enter', rect: { left: 0, top: 0, width: 2560, height: 1440 }, dpr: 1.5 },
    { name: 'fullscreen exit', rect: { left: 0, top: 0, width: 1280, height: 720 }, dpr: 1 },
    { name: 'offset container', rect: { left: 40, top: 24, width: 1100, height: 680 }, dpr: 1.5 },
    { name: 'walled pit arena', rect: { left: 0, top: 0, width: 2560, height: 1080 }, dpr: 1, arena: 'pit' },
    { name: 'gates arena', rect: { left: 0, top: 0, width: 915, height: 412 }, dpr: 2.5, arena: 'gates' },
    { name: 'quality low', rect: { left: 0, top: 0, width: 1920, height: 1080 }, dpr: 2, quality: 'low' },
    { name: 'quality high', rect: { left: 0, top: 0, width: 1920, height: 1080 }, dpr: 2, quality: 'high' },
    { name: 'cross arena narrow', rect: { left: 0, top: 0, width: 800, height: 900 }, dpr: 1, arena: 'cross' },
  ];

  const initialSizes = calls.filter((x): x is Sized => x.kind === 'size');
  expect(initialSizes.length).toBeGreaterThan(0);
  let lastSize: { width: number; height: number } = { width: initialSizes[initialSizes.length - 1]!.width, height: initialSizes[initialSizes.length - 1]!.height };
  for (const c of cases) {
    const prevDpr = globalThis.devicePixelRatio;
    const prevSize = { ...rect };
    const beforeCase = calls.length;
    if (c.arena) {
      world = createWorld({ arena: arenaOf(c.arena, 2), people: ['a', 'b'], seed: 1 });
      view.begin(world, people);
    }
    if (c.quality) settings.quality = c.quality;
    rect = c.rect;
    vi.stubGlobal('devicePixelRatio', c.dpr);

    // Changing size/dpr/arena/quality alone (including begin()) must NOT have called setSize before show()
    expect(calls.slice(beforeCase).filter((x) => x.kind === 'size'), `${c.name}: no setSize before show`).toEqual([]);
    const beforeShow = calls.length;
    view.show(frameOf());
    const stepCalls = calls.slice(beforeShow);

    // Every render must happen in the same show(), AFTER any setSize (never setSize after render)
    const renders = stepCalls.map((x, i) => (x.kind === 'render' ? i : -1)).filter((i) => i >= 0);
    const renderIndex = renders.length ? renders[renders.length - 1]! : -1;
    expect(renderIndex, c.name).toBeGreaterThanOrEqual(0);
    for (let i = renderIndex + 1; i < stepCalls.length; i++) expect(stepCalls[i]!.kind, c.name).not.toBe('size');

    const sizes = stepCalls.filter((x): x is Sized => x.kind === 'size');
    const sized = sizes.length ? sizes[sizes.length - 1] : undefined;
    if (sized) lastSize = { width: sized.width, height: sized.height };
    if (c.dpr !== prevDpr && c.rect.width === prevSize.width && c.rect.height === prevSize.height && !c.arena && !c.quality) {
      expect(stepCalls.some((x) => x.kind === 'pixelRatio'), `${c.name}: dpr updated`).toBe(true);
      expect(sized, `${c.name}: buffer resized for new dpr`).toBeDefined();
    }

    const drawn = stepCalls[renderIndex] as Drawn;
    const cssW = parseFloat(canvas!.style.width), cssH = parseFloat(canvas!.style.height);
    expect(cssW, c.name).toBeGreaterThan(0);
    expect(cssH, c.name).toBeGreaterThan(0);
    expect(lastSize, c.name).toEqual({ width: cssW, height: cssH });

    // Camera projection matrix ratio matches canvas CSS aspect with zero stretch
    expect(drawn.aspect, c.name).toBeCloseTo(cssW / cssH, 5);
    expect(drawn.projRatio, c.name).toBeCloseTo(cssW / cssH, 5);

    // A circle of radius 1 m on the arena floor projects to an exact circle on screen
    const cx = world.arena.width / 2, cy = world.arena.height / 2;
    const left = view.spot(cx - 1, cy), right = view.spot(cx + 1, cy), up = view.spot(cx, cy - 1), down = view.spot(cx, cy + 1);
    const pxW = Math.hypot(right.x - left.x, right.y - left.y), pxH = Math.hypot(down.x - up.x, down.y - up.y);
    expect(pxW / pxH, `${c.name}: circle ratio`).toBeCloseTo(1, 4);

    // place() inverts spot() from the exact same measurement
    const p = view.spot(cx + 2, cy - 1.5), back = view.place(p.x, p.y)!;
    expect(back.x, c.name).toBeCloseTo(cx + 2, 3);
    expect(back.y, c.name).toBeCloseTo(cy - 1.5, 3);
  }

  // A transient 0x0 size (e.g. hidden tab or fullscreen transition) does not break the next real frame
  const countBeforeZero = calls.length;
  rect = { left: 0, top: 0, width: 0, height: 0 };
  view.show(frameOf());
  expect(calls.length).toBe(countBeforeZero);
  rect = { left: 0, top: 0, width: 1600, height: 900 };
  view.show(frameOf());
  const finalDrawn = calls[calls.length - 1] as Drawn;
  expect(finalDrawn.kind).toBe('render');
  expect(finalDrawn.projRatio).toBeCloseTo(parseFloat(canvas!.style.width) / parseFloat(canvas!.style.height), 5);
});
