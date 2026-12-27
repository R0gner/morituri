/**
 * The only place that makes a renderer. WebGPURenderer takes WebGPU, and WebGL 2 by itself where there is none.
 * ?renderer=old takes the WebGLRenderer instead, ?renderer=webgl the new one without WebGPU.
 */
import { ACESFilmicToneMapping, PCFShadowMap, SkinnedMesh, WebGPURenderer, type BufferAttribute, type Object3D } from 'three/webgpu';
import type { WebGLRenderer } from 'three';
import { made } from '../report';
import type { Trouble, Way } from './lasting';

export type AnyRenderer = WebGPURenderer | WebGLRenderer;

export async function createRenderer(canvas: HTMLCanvasElement, which = '', trouble: Trouble = { lost() {}, wrong() {} }): Promise<AnyRenderer> {
  const renderer = await make(canvas, which);
  watch(canvas, renderer, trouble);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  return renderer;
}

export const wayOf = (renderer: AnyRenderer): Way => ((renderer as { backend?: { isWebGPUBackend?: boolean } }).backend?.isWebGPUBackend ? 'webgpu' : 'webgl');

/** What is most likely to stay after this was lost: the other way to the chip, so another part of the driver. From WebGL that is WebGPU, if
 * there is a real one. Without it, and from WebGPU, the older renderer: it goes through WebGL as well, but hands its numbers over in
 * another way than the new one does. */
export async function instead(lost: Way): Promise<string> {
  if (lost === 'webgpu') return 'old';
  const adapter = await (navigator.gpu as GPU | undefined)?.requestAdapter().catch(() => null);
  return adapter && !adapter.info.isFallbackAdapter ? '' : 'old';
}

/** WebGPU makes large numbers out of those of the bones, in the shape itself. The old renderer cannot read them any more: nothing of the body is seen.
 * All gladiators share these numbers, so once is enough. */
export function readable(renderer: AnyRenderer, object: Object3D): void {
  if (!('isWebGLRenderer' in renderer)) return;
  object.traverse((o) => {
    const bones = o instanceof SkinnedMesh ? o.geometry.getAttribute('skinIndex') : null;
    if (bones?.array instanceof Uint32Array) (bones as BufferAttribute).array = Uint16Array.from(bones.array);
  });
}

/** three says it for some ways to get lost and not for others, so the device is asked itself */
function watch(canvas: HTMLCanvasElement, renderer: AnyRenderer, { lost, wrong }: Trouble): void {
  canvas.addEventListener('webglcontextlost', lost);
  const { device } = ((renderer as { backend?: { device?: Partial<GPUDevice> } }).backend ?? {});
  if (!device?.lost) return;
  void device.lost.then(lost);
  device.addEventListener!('uncapturederror', wrong);
}

async function make(canvas: HTMLCanvasElement, which: string): Promise<AnyRenderer> {
  if (which === 'old') {
    const { WebGLRenderer } = await import('three');
    return new WebGLRenderer({ canvas, antialias: true });
  }
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: which === 'webgl' });
  await renderer.init();
  timed(renderer);
  withoutBlocks(renderer);
  return renderer;
}

/** Bones go through a small picture, as the older renderer has always done it, and not through a block of 56 matrices that is read with a
 * changing index. Mesa on Adreno mixes up the poses in such a block (#45), and the compiler of Direct3D may take very long for one. Places of
 * instances go through attributes for the same reason, so that one shader does for any number of them. */
function withoutBlocks(renderer: WebGPURenderer): void {
  const { backend } = renderer as unknown as { backend: { isWebGLBackend?: boolean; capabilities: { maxUniformBlockSize?: number | null } } };
  if (backend.isWebGLBackend) backend.capabilities.maxUniformBlockSize = 0;
}

interface Drawn { object: Object3D; material: { type: string } }
interface Maker { createRenderPipeline(drawn: Drawn, promises: Promise<unknown>[] | null): void }
/** How long each shader takes, for src/report.ts: Direct3D may need a hundred times as long as others */
function timed(renderer: WebGPURenderer): void {
  const backend = renderer.backend as unknown as Maker, own = backend.createRenderPipeline;
  backend.createRenderPipeline = function (drawn, promises) {
    const from = performance.now(), before = promises?.length ?? 0, tell = (): void => made(`${drawn.object.type} ${drawn.material.type}`, performance.now() - from);
    own.call(this, drawn, promises);
    const later = promises?.[before];
    if (later) void later.then(tell, tell); else tell();
  };
}
