/** One low sun with shadows, and a sky that also lights and mirrors in metal. How they are in which arena stands in arenas/. */
import { DataTexture, DataUtils, DirectionalLight, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, RepeatWrapping, Vector3 } from 'three/webgpu';
import type { Arena } from '../sim';
import { moodOf, type Mood } from './arenas';

export class Sun extends DirectionalLight {
  private from = new Vector3(0, 1, 0);

  constructor() {
    super();
    this.castShadow = true;
    this.shadow.autoUpdate = false;
    this.shadow.bias = -0.0006;
    this.shadow.normalBias = 0.02;
    this.shadow.intensity = 0.82;
  }
  shine({ sun, light, strong }: Mood): void {
    this.from = sun;
    this.color.copy(light);
    this.intensity = strong;
  }
  /** The shadows of so much ground around a place. The smaller, the sharper. */
  cover(x: number, z: number, wide: number, high: number): void {
    const { from } = this, { camera } = this.shadow;
    this.target.position.set(x, 0, z);
    this.position.copy(from).multiplyScalar(45).add(this.target.position);
    // The rectangle as the sun sees it: across its way, and along it, which is shortened
    const far = Math.hypot(from.x, from.z), ax = Math.abs(from.x) / far, az = Math.abs(from.z) / far;
    const across = (wide * az + high * ax) / 2 + 0.5, along = ((wide * ax + high * az) / 2) * from.y + 2.2;
    Object.assign(camera, { left: -across, right: across, top: along, bottom: -along, near: 15, far: 80 });
    camera.updateProjectionMatrix();
    this.target.updateMatrixWorld();
  }
  /** Both renderers see the new size and change their picture of the shadows themselves */
  size(pixels: number): void { this.shadow.mapSize.set(pixels, pixels); this.fresh(); }
  /** The shadows are drawn anew with the next picture. Nobody else does it. */
  fresh(): void { this.shadow.needsUpdate = true; }
  whole(arena: Arena): void { this.cover(0, 0, arena.width + 3, arena.height + 3); }
}

/** The sky all around as a small picture: warm towards the sun, blue above, sand below */
const skies = new Map<Mood, DataTexture>();
export function skyOf(mood: Mood): DataTexture {
  const there = skies.get(mood), { sun, top, rim, low } = mood;
  if (there) return there;
  const w = 128, h = 64, data = new Uint16Array(w * h * 4), v = new Vector3();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // The first row is at the bottom. Directions as three reads such a picture.
    const up = ((y + 0.5) / h - 0.5) * Math.PI, round = ((x + 0.5) / w - 0.5) * Math.PI * 2;
    v.set(Math.cos(up) * Math.cos(round), Math.sin(up), Math.cos(up) * Math.sin(round));
    const near = Math.max(0, v.dot(sun)), glow = near ** 6 * 1.6 + near ** 60 * 5, t = Math.max(0, v.y) ** 0.55;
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
  skies.set(mood, t);
  return t;
}
/** The one of the evening, for looking at things one by one */
export const sky = (): DataTexture => skyOf(moodOf('sands'));
