/**
 * The only place that makes a renderer. WebGPURenderer takes WebGPU, and WebGL 2 by itself where there is none.
 * ?renderer=old takes the WebGLRenderer instead, ?renderer=webgl the new one without WebGPU.
 */
import { ACESFilmicToneMapping, PCFShadowMap, SkinnedMesh, WebGPURenderer, type BufferAttribute, type Object3D } from 'three/webgpu';
import type { WebGLRenderer } from 'three';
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
  avoidBrokenBoneUbo(renderer);
  return renderer;
}

/** On Adreno with Mesa Freedreno (OpenGL ES 3.2), indexing mat4[] bone matrices in a UBO corrupts skinned meshes
 * across tile bands (mixing pose, T-pose, and black blocks). Lowering the limit makes three.js use a bone texture. */
function avoidBrokenBoneUbo(renderer: WebGPURenderer): void {
  const backend = (renderer as unknown as {
    backend?: { isWebGLBackend?: boolean; gl?: WebGL2RenderingContext; capabilities?: { maxUniformBlockSize?: number | null } };
  }).backend;
  if (!backend?.isWebGLBackend || !backend.gl || !backend.capabilities) return;
  const info = backend.gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(info ? backend.gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : backend.gl.getParameter(backend.gl.RENDERER));
  if (/Adreno|Freedreno/i.test(name) && /OpenGL ES/i.test(name)) backend.capabilities.maxUniformBlockSize = 1024;
}
