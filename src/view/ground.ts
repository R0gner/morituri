/**
 * The sand, and everything that stays on it: blood, footprints, scars. They are painted into the picture of the ground once
 * and cost nothing afterwards. The picture fits to itself like the arena: what runs over an edge goes on at the other side.
 */
import { BufferAttribute, BufferGeometry, Color, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, OrthographicCamera, PlaneGeometry, RenderTarget, RepeatWrapping, Scene, SRGBColorSpace, Vector2, type WebGPURenderer } from 'three/webgpu';
import { numbers, type Arena } from '../sim';
import type { Mood } from './arenas';
import { dice, noise } from './noise';
import { copiesOf } from './pen';
import { Quads, type Field } from './quads';
import type { AnyRenderer } from './renderer';
import { forget } from './twins';

/** How far the sand goes on behind the edge */
export const BEYOND = 6;
const PIXELS = 2048, GRAIN = 512, GRAIN_METRES = 5;

let sand: DataTexture | null = null, grain: DataTexture | null = null;
/** Colours of the whole ground: trodden paths, darker and lighter places */
function sandPicture(): DataTexture {
  if (sand) return sand;
  const w = 1024, h = 576, data = new Uint8Array(w * h * 4), broad = noise(1, 6, 4), middle = noise(2, 26, 15), fine = noise(3, 120, 68), dust = noise(4, 512, 288);
  // Calm in the small and a little cooler than skin and leather, so that nobody gets lost in it
  const dark = [128, 107, 83], light = [177, 155, 125];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = x / w, v = y / h, t = broad(u, v) * 0.52 + middle(u, v) * 0.26 + fine(u, v) * 0.07 + dust(u, v) * 0.15;
    const s = Math.min(1, Math.max(0, (t - 0.2) * 1.65));
    for (let k = 0; k < 3; k++) data[(y * w + x) * 4 + k] = dark[k]! + (light[k]! - dark[k]!) * s;
    data[(y * w + x) * 4 + 3] = 255;
  }
  sand = ready(new DataTexture(data, w, h));
  sand.colorSpace = SRGBColorSpace;
  return sand;
}
/** How the sand is raised: soft hollows, ripples of the wind, grains. Repeats every few metres. */
function grainPicture(): DataTexture {
  if (grain) return grain;
  const n = GRAIN, high = new Float32Array(n * n), hollow = noise(11, 6), bend = noise(12, 4), step = noise(13, 26), fine = noise(14, 128), place = noise(15, 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n, ripple = Math.sin((v * 19 + u * 6 + bend(u, v) * 2.6) * Math.PI * 2) * Math.max(0, place(u, v) - 0.35);
    high[y * n + x] = hollow(u, v) * 5 + step(u, v) * 1.5 + ripple * 0.8 + fine(u, v) * 0.42;
  }
  const data = new Uint8Array(n * n * 4), at = (x: number, y: number): number => high[((y + n) % n) * n + ((x + n) % n)]!;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * 1.1, dy = (at(x, y - 1) - at(x, y + 1)) * 1.1, long = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    data.set([(dx / long * 0.5 + 0.5) * 255, (dy / long * 0.5 + 0.5) * 255, (1 / long * 0.5 + 0.5) * 255, 255], i);
  }
  return grain = ready(new DataTexture(data, n, n));
}
function ready(t: DataTexture): DataTexture {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

interface Hole { x: number; z: number }
/** In the space of the picture: below every hatch, and wherever it is seen once more across an open edge */
const holesOf = (arena: Arena): Hole[] => arena.boxes.flatMap(({ x, y }) => copiesOf(arena, x, y).map(([dx, dz]) => ({ x: x - arena.width / 2 + dx, z: y - arena.height / 2 + dz })));
/** Flat, with these holes: a net of rectangles without those. Every line goes all the way through, so there are no cracks. */
export function holed(wide: number, high: number, holes: readonly Hole[]): BufferGeometry {
  // Its edge is below the frame of the hatch
  const hx = numbers.LIFT.x + 0.04, hz = numbers.LIFT.y + 0.04, lines = (half: number, at: readonly number[], size: number): number[] => [...new Set([-half, half, ...at.flatMap((c) => [c - size, c + size])].filter((v) => Math.abs(v) <= half))].sort((a, b) => a - b);
  const xs = lines(wide / 2, holes.map((h) => h.x), hx), zs = lines(high / 2, holes.map((h) => h.z), hz), index: number[] = [];
  for (let j = 0; j + 1 < zs.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
    const x = (xs[i]! + xs[i + 1]!) / 2, z = (zs[j]! + zs[j + 1]!) / 2, a = j * xs.length + i, b = a + xs.length;
    if (!holes.some((h) => Math.abs(h.x - x) < hx && Math.abs(h.z - z) < hz)) index.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(zs.flatMap((z) => xs.flatMap((x) => [x, 0, z]))), 3));
  out.setAttribute('normal', new BufferAttribute(new Float32Array(zs.flatMap(() => xs.flatMap(() => [0, 1, 0]))), 3));
  out.setIndex(index);
  return out;
}

export class Ground {
  readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly target: RenderTarget;
  private readonly stamps = new Quads({ most: 700, hidden: false });
  private readonly scene = new Scene();
  private readonly camera: OrthographicCamera;
  private readonly base: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private fresh = true;

  constructor(private readonly arena: Arena, { sand: tint, old }: Pick<Mood, 'sand' | 'old'>) {
    const { width, height } = arena, wide = width + BEYOND * 2, high = height + BEYOND * 2;
    this.target = new RenderTarget(PIXELS, Math.round((PIXELS * height) / width), { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 8 });
    const plane = holed(wide, high, holesOf(arena)), at = plane.getAttribute('position'), uv = new BufferAttribute(new Float32Array(at.count * 2), 2);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + at.getX(i) / width, 0.5 - at.getZ(i) / height);
    plane.setAttribute('uv', uv);
    const normals = grainPicture().clone();
    normals.repeat.set(Math.round(width / GRAIN_METRES), Math.round(height / GRAIN_METRES));
    normals.needsUpdate = true;
    this.mesh = new Mesh(plane, new MeshStandardMaterial({ map: this.target.texture, normalMap: normals, normalScale: new Vector2(0.42, 0.42), roughness: 0.95, metalness: 0 }));
    this.mesh.receiveShadow = true;
    this.base = new Mesh(new PlaneGeometry(width, height).rotateX(-Math.PI / 2), new MeshBasicMaterial({ map: sandPicture(), color: tint, depthTest: false, depthWrite: false }));
    this.base.renderOrder = -1;
    this.camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0.1, 10);
    this.camera.position.y = 5;
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(0, 0, 0);
    this.scene.add(this.base, this.stamps.mesh);
    this.stamps.begin();
    this.older(old);
  }

  /** What was here before them: footprints and scuffs all over, a little old blood where it is darkest */
  private older(blood: number): void {
    const roll = dice(Math.round(this.arena.width * 100) + this.arena.walls.length), { width, height } = this.arena, trod = new Color(0.22, 0.13, 0.065), old = new Color(0.14, 0.035, 0.02);
    for (let i = 0; i < 34; i++) {
      let x = roll() * width, y = roll() * height, way = roll() * 6.3;
      for (let n = 0; n < 9; n++) {
        way += (roll() - 0.5) * 0.7;
        x = (x + Math.cos(way) * 0.62 + width) % width;
        y = (y + Math.sin(way) * 0.62 + height) % height;
        const side = n % 2 ? 0.12 : -0.12;
        this.stamp('foot', x - Math.sin(way) * side, y + Math.cos(way) * side, 0.55, 0.55, way, trod, 0.24 + roll() * 0.2);
      }
    }
    for (let i = 0; i < 40; i++) this.stamp('scuff', roll() * width, roll() * height, 0.8 + roll() * 1.8, 0.5 + roll() * 0.6, roll() * 6.3, trod, 0.35 + roll() * 0.4);
    for (let i = 0; i < blood; i++) this.stamp('splat1', roll() * width, roll() * height, 0.6 + roll() * 0.9, 0.6 + roll() * 0.6, roll() * 6.3, old, 0.3 + roll() * 0.2);
  }

  /** x and y of the rules. Is seen from the next picture on. */
  stamp(field: Field, x: number, y: number, long: number, wide: number, angle: number, color: Color, alpha: number): void {
    const { width, height } = this.arena;
    for (const [dx, dz] of copiesOf(this.arena, x, y, long)) this.stamps.flat(field, x - width / 2 + dx, 0, y - height / 2 + dz, long, wide, angle, color, alpha);
  }

  /** Makes the shaders for painting, without waiting for them in the middle of a picture */
  async prepare(renderer: AnyRenderer): Promise<void> {
    const r = renderer as WebGPURenderer;
    r.setRenderTarget(this.target);
    const made = r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(null);
    await made;
  }
  /** Before each picture: paints what is new */
  paint(renderer: AnyRenderer): void {
    if (!this.stamps.end() && !this.fresh) return;
    this.base.visible = this.fresh;
    const { autoClear } = renderer, r = renderer as { setRenderTarget(t: RenderTarget | null): void; render(s: Scene, c: OrthographicCamera): void; autoClear: boolean };
    r.autoClear = this.fresh;
    // The new renderer keeps such a picture with its first row on top, the old one at the bottom
    if (!('isWebGLRenderer' in renderer)) this.target.texture.repeat.y = -1;
    r.setRenderTarget(this.target);
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
    r.autoClear = autoClear;
    this.fresh = false;
    this.stamps.begin();
  }

  dispose(): void {
    forget(this.scene);
    forget(this.mesh);
    this.target.dispose();
    this.stamps.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.normalMap!.dispose();
    this.mesh.material.dispose();
    this.base.geometry.dispose();
    this.base.material.dispose();
  }
}
