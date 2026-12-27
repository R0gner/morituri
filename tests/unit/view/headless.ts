/** What the picture needs of a browser when nobody draws it: enough for `createView` with a renderer that does nothing */
import { vi } from 'vitest';

export const stub = (): void => {
  const c2d = new Proxy({}, { get: (_, k) => (k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  const canvas = () => ({ style: {}, width: 0, height: 0, getContext: () => c2d, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1920, height: 1080 }), addEventListener() {} });
  vi.stubGlobal('document', { createElement: canvas });
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
};
export const place = { clientWidth: 1920, clientHeight: 1080, replaceChildren() {} } as unknown as HTMLElement;
