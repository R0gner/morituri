/**
 * The only place that makes a renderer. WebGPURenderer takes WebGPU, and WebGL 2 by itself where there is none.
 * ?renderer=old takes the WebGLRenderer instead, ?renderer=webgl the new one without WebGPU.
 */
import { ACESFilmicToneMapping, PCFShadowMap, WebGPURenderer } from 'three/webgpu';
import type { WebGLRenderer } from 'three';

export type AnyRenderer = WebGPURenderer | WebGLRenderer;

export async function createRenderer(canvas: HTMLCanvasElement, which = ''): Promise<AnyRenderer> {
  const renderer = await make(canvas, which);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  return renderer;
}

async function make(canvas: HTMLCanvasElement, which: string): Promise<AnyRenderer> {
  if (which === 'old') {
    const { WebGLRenderer } = await import('three');
    return new WebGLRenderer({ canvas, antialias: true });
  }
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: which === 'webgl' });
  await renderer.init();
  return renderer;
}
