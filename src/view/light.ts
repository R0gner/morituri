/** Late afternoon: one low warm sun with shadows, and a sky that also lights and mirrors in metal. */
import { DataTexture, DataUtils, DirectionalLight, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, RepeatWrapping, Vector3 } from 'three/webgpu';
import type { Arena } from '../sim';

/** From the ground to the sun: from the upper left of the screen, 33 degrees high */
export const SUN = new Vector3(-0.72, 0.56, -0.41).normalize();
/** So long is the shadow of something one metre high */
export const SHADOW = Math.hypot(SUN.x, SUN.z) / SUN.y;

export class Sun extends DirectionalLight {
  constructor() {
    super('#ffc58a', 5.2);
    this.castShadow = true;
    this.shadow.bias = -0.0006;
    this.shadow.normalBias = 0.02;
    this.shadow.intensity = 0.92;
  }
  /** The shadows of so much ground around a place. The smaller, the sharper. */
  cover(x: number, z: number, wide: number, high: number): void {
    const { camera } = this.shadow;
    this.target.position.set(x, 0, z);
    this.position.copy(SUN).multiplyScalar(45).add(this.target.position);
    // The rectangle as the sun sees it: across its way, and along it, which is shortened
    const far = Math.hypot(SUN.x, SUN.z), ax = Math.abs(SUN.x) / far, az = Math.abs(SUN.z) / far;
    const across = (wide * az + high * ax) / 2 + 0.5, along = ((wide * ax + high * az) / 2) * SUN.y + 2.2;
    Object.assign(camera, { left: -across, right: across, top: along, bottom: -along, near: 15, far: 80 });
    camera.updateProjectionMatrix();
    this.target.updateMatrixWorld();
  }
  size(pixels: number): void {
    if (this.shadow.mapSize.x === pixels) return;
    this.shadow.mapSize.set(pixels, pixels);
    this.shadow.map?.dispose();
    this.shadow.map = null;
  }
  whole(arena: Arena): void { this.cover(0, 0, arena.width + 3, arena.height + 3); }
}

/** The sky all around as a small picture: warm towards the sun, blue above, sand below */
export function sky(): DataTexture {
  const w = 128, h = 64, data = new Uint16Array(w * h * 4), v = new Vector3(), top = [0.62, 0.78, 1.15], rim = [1.5, 0.82, 0.42], low = [0.3, 0.19, 0.1];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // The first row is at the bottom. Directions as three reads such a picture.
    const up = ((y + 0.5) / h - 0.5) * Math.PI, round = ((x + 0.5) / w - 0.5) * Math.PI * 2;
    v.set(Math.cos(up) * Math.cos(round), Math.sin(up), Math.cos(up) * Math.sin(round));
    const near = Math.max(0, v.dot(SUN)), glow = near ** 6 * 1.6 + near ** 60 * 5, t = Math.max(0, v.y) ** 0.55;
    for (let k = 0; k < 3; k++) {
      const c = v.y < 0 ? low[k]! : rim[k]! + (top[k]! - rim[k]!) * t;
      data[(y * w + x) * 4 + k] = DataUtils.toHalfFloat(c + (v.y < -0.05 ? 0 : glow * [1.6, 1, 0.5][k]!));
    }
    data[(y * w + x) * 4 + 3] = DataUtils.toHalfFloat(1);
  }
  const t = new DataTexture(data, w, h);
  t.type = HalfFloatType;
  t.mapping = EquirectangularReflectionMapping;
  t.wrapS = RepeatWrapping;
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
