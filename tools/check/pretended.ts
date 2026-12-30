/** What the picture needs of a browser and of its models when nobody draws it: enough for `createView`, with a renderer that does nothing */
import { Object3D } from 'three/webgpu';

/** Instead of the same names in src/view/renderer.ts */
export const renderer = {
  createRenderer: async () => ({ info: { render: {}, memory: {} }, setPixelRatio() {}, setSize() {}, setRenderTarget() {}, compileAsync: async () => {}, render() {}, setAnimationLoop() {}, dispose() {} }),
  wayOf: () => 'webgl', instead: async () => '', readable() {},
};
/** Instead of the same names in src/view/fighter/model.ts. The bones are the real ones. */
export const model = { makeMesh: async () => new Object3D(), loadShape: async () => null };

export function browser(): void {
  const c2d = new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const canvas = () => ({ style: {}, width: 0, height: 0, getContext: () => c2d, getBoundingClientRect: () => ({ left: 0, top: 0, width: place.clientWidth, height: place.clientHeight }), addEventListener() {} });
  Object.assign(globalThis, {
    document: { createElement: canvas }, devicePixelRatio: 1, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {},
    ResizeObserver: class { observe() {} disconnect() {} },
  });
}
export const place = { clientWidth: 1920, clientHeight: 1080, replaceChildren() {} } as unknown as HTMLElement;
/** Where a breath begins and how sparks fly is up to chance, and with it how far a head shakes: here it is the same every time. Says how the real one comes back. */
export function sameChance(seed: number): () => void {
  const own = Math.random;
  let a = seed;
  Math.random = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return () => { Math.random = own; };
}
