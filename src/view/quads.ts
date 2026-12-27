/**
 * Flat pictures without light, all in one go: marks on the ground, dust, blood in the air, trails. For every picture anew.
 * What they show comes from one small picture with sixteen fields, white on nothing, so that the colour is free.
 */
import { BufferAttribute, BufferGeometry, Color, DataTexture, DynamicDrawUsage, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, type Object3D, type Vector3 } from 'three/webgpu';
import { dice } from './noise';

export const FIELDS = { disc: 0, ring: 1, splat0: 2, splat1: 3, splat2: 4, streak: 5, glint: 6, puff: 7, aim: 8, foot: 9, solid: 10, scuff: 11, thin: 12, glow: 13, pool: 14, rim: 15 } as const;
export type Field = keyof typeof FIELDS;
const SIDE = 4, SIZE = 128;

let sheet: DataTexture | null = null;
function fields(): DataTexture {
  if (sheet) return sheet;
  const canvas = Object.assign(document.createElement('canvas'), { width: SIDE * SIZE, height: SIDE * SIZE }), c = canvas.getContext('2d', { willReadFrequently: true })!;
  const soft = (from: number, to: number): void => {
    const g = c.createRadialGradient(0, 0, from, 0, 0, to);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.5, '#fff8');
    g.addColorStop(1, '#fff0');
    c.fillStyle = g;
    c.fillRect(-60, -60, 120, 120);
  };
  const dot = (x: number, y: number, r: number): void => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
  const splat = (seed: number) => (): void => {
    const roll = dice(seed);
    for (let i = 0; i < 9; i++) { const a = roll() * 7, far = roll() * 13; dot(Math.cos(a) * far, Math.sin(a) * far, 6 + roll() * 10); }
    // Drops that have flown farther, most of them in the direction of the hit (to the right)
    for (let i = 0; i < 26; i++) { const a = (roll() - 0.5) * (i % 3 ? 1.5 : 6), far = 22 + roll() * 32; dot(Math.cos(a) * far, Math.sin(a) * far, (1 - far / 62) * 6 * roll() + 1); }
  };
  const ring = (radius: number, wide: number): void => { c.lineWidth = wide; c.beginPath(); c.arc(0, 0, radius, 0, Math.PI * 2); c.stroke(); };
  const paint: Record<Field, () => void> = {
    disc: () => soft(0, 58),
    // Around the feet, open where they look (to the right), with a point there
    ring() {
      c.lineWidth = 7;
      c.beginPath(); c.arc(0, 0, 44, 0.42, Math.PI * 2 - 0.42); c.stroke();
      c.beginPath(); c.moveTo(61, 0); c.lineTo(44, -13); c.lineTo(49, 0); c.lineTo(44, 13); c.fill();
    },
    // A thin line around all of the ring, hollow where the ring is: under it a dark colour would become lighter
    rim() {
      c.lineWidth = 12.5;
      c.beginPath(); c.arc(0, 0, 44, 0.36, Math.PI * 2 - 0.36); c.stroke();
      c.lineWidth = 6; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(60, 0); c.lineTo(44, -13); c.lineTo(49, 0); c.lineTo(44, 13); c.closePath(); c.fill(); c.stroke();
      c.globalCompositeOperation = 'destination-out';
      c.lineWidth = 6;
      c.beginPath(); c.arc(0, 0, 44, 0.42, Math.PI * 2 - 0.42); c.stroke();
      c.beginPath(); c.moveTo(60, 0); c.lineTo(44.5, -12); c.lineTo(49.5, 0); c.lineTo(44.5, 12); c.fill();
    },
    splat0: splat(3), splat1: splat(8), splat2: splat(21),
    streak() { c.scale(1, 0.16); soft(0, 58); },
    glint() { for (const turn of [0, Math.PI / 2]) { c.save(); c.rotate(turn); c.scale(1, 0.07); soft(4, 58); c.restore(); } c.scale(0.3, 0.3); soft(0, 58); },
    puff() { const roll = dice(5); c.globalAlpha = 0.34; for (let i = 0; i < 12; i++) { c.save(); c.translate((roll() - 0.5) * 48, (roll() - 0.5) * 48); c.scale(0.55, 0.55); soft(0, 58); c.restore(); } },
    aim() { ring(48, 6); for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.fillRect(24, -3, 22, 6); } dot(0, 0, 5); },
    foot() { c.scale(1, 0.42); dot(-14, 0, 17); dot(14, 0, 24); },
    solid: () => c.fillRect(-64, -64, 128, 128),
    scuff() { const roll = dice(9); c.globalAlpha = 0.5; for (let i = 0; i < 16; i++) c.fillRect(-52 + roll() * 30, (roll() - 0.5) * 60, 30 + roll() * 44, 1.5 + roll() * 3); },
    thin: () => ring(56, 3),
    // Long and soft at both ends, the same all along
    glow() { c.filter = 'blur(9px)'; c.fillRect(-46, -26, 92, 52); c.filter = 'none'; },
    // Thick, with a rim that has run into the sand unevenly
    pool() { const wave = dice(17), high = [2, 3, 5, 7].map((n) => [n, 5 / n + wave() * 3, wave() * 6] as const); c.beginPath(); for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2, r = 44 + high.reduce((sum, [n, much, from]) => sum + Math.sin(a * n + from) * much, 0); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); },
  };
  for (const [name, i] of Object.entries(FIELDS) as [Field, number][]) {
    c.save();
    c.beginPath(); c.rect((i % SIDE) * SIZE, Math.floor(i / SIDE) * SIZE, SIZE, SIZE); c.clip();
    c.translate((i % SIDE + 0.5) * SIZE, (Math.floor(i / SIDE) + 0.5) * SIZE);
    c.fillStyle = c.strokeStyle = '#fff';
    paint[name]();
    c.restore();
  }
  const { data } = c.getImageData(0, 0, canvas.width, canvas.height), out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 4) { out[i] = out[i + 1] = out[i + 2] = 255; out[i + 3] = data[i + 3]!; }
  sheet = new DataTexture(out, canvas.width, canvas.height);
  sheet.magFilter = LinearFilter;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return sheet;
}

export interface Options { most: number; order?: number; hidden?: boolean }

export class Quads {
  readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly at: Float32Array;
  private readonly colors: Float32Array;
  private readonly uvs: Float32Array;
  private count = 0;
  private readonly most: number;
  /** To the right and up on the screen, for what always faces the camera */
  private rx = 1; private ry = 0; private rz = 0; private ux = 0; private uy = 0; private uz = -1;

  /** hidden: below or behind something solid it is not seen */
  constructor({ most, order = 0, hidden = true }: Options) {
    this.most = most;
    this.at = new Float32Array(most * 12);
    this.colors = new Float32Array(most * 16);
    this.uvs = new Float32Array(most * 8);
    const geometry = new BufferGeometry(), index = new Uint16Array(most * 6);
    for (let i = 0; i < most; i++) index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
    for (const [name, array, size] of [['position', this.at, 3], ['color', this.colors, 4], ['uv', this.uvs, 2]] as const) {
      const attribute = new BufferAttribute(array, size);
      attribute.setUsage(DynamicDrawUsage);
      geometry.setAttribute(name, attribute);
    }
    geometry.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(geometry, new MeshBasicMaterial({ map: fields(), vertexColors: true, transparent: true, depthWrite: false, depthTest: hidden, side: 2 }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  begin(camera?: Object3D): void {
    this.count = 0;
    if (!camera) return;
    const e = camera.matrixWorld.elements;
    [this.rx, this.ry, this.rz, this.ux, this.uy, this.uz] = [e[0]!, e[1]!, e[2]!, e[4]!, e[5]!, e[6]!];
  }
  /** How many there were. Nothing is drawn without any. */
  end(): number {
    const { geometry } = this.mesh, { count } = this;
    this.mesh.visible = count > 0;
    geometry.setDrawRange(0, count * 6);
    if (count) {
      for (const [name, size] of [['position', 12], ['color', 16], ['uv', 8]] as const) {
        const a = geometry.getAttribute(name) as BufferAttribute;
        a.clearUpdateRanges();
        a.addUpdateRange(0, count * size);
        a.needsUpdate = true;
      }
    }
    return count;
  }

  /** On the ground, or as high as y. Its right side points along `angle` of the rules. */
  flat(field: Field, x: number, y: number, z: number, long: number, wide: number, angle: number, color: Color, alpha: number): void {
    const c = Math.cos(angle) * long / 2, s = Math.sin(angle) * long / 2, a = -Math.sin(angle) * wide / 2, b = Math.cos(angle) * wide / 2;
    this.quad(field, color, alpha, alpha, x - c - a, y, z - s - b, x + c - a, y, z + s - b, x + c + a, y, z + s + b, x - c + a, y, z - s + b);
  }
  /** Always towards the camera, turned by `turn` */
  facing(field: Field, x: number, y: number, z: number, long: number, wide: number, turn: number, color: Color, alpha: number): void {
    const c = Math.cos(turn) / 2, s = Math.sin(turn) / 2;
    const ax = (this.rx * c + this.ux * s) * long, ay = (this.ry * c + this.uy * s) * long, az = (this.rz * c + this.uz * s) * long;
    const bx = (this.ux * c - this.rx * s) * wide, by = (this.uy * c - this.ry * s) * wide, bz = (this.uz * c - this.rz * s) * wide;
    this.quad(field, color, alpha, alpha, x - ax - bx, y - ay - by, z - az - bz, x + ax - bx, y + ay - by, z + az - bz, x + ax + bx, y + ay + by, z + az + bz, x - ax + bx, y - ay + by, z - az + bz);
  }
  /** Between two lines, a0 to b0 and a1 to b1, each with its own strength: a piece of a trail. dx, dz: moved, for the other side of an edge. */
  strip(a0: Vector3, b0: Vector3, a1: Vector3, b1: Vector3, color: Color, from: number, to: number, dx = 0, dz = 0): void {
    this.quad('solid', color, from, to, a0.x + dx, a0.y, a0.z + dz, a1.x + dx, a1.y, a1.z + dz, b1.x + dx, b1.y, b1.z + dz, b0.x + dx, b0.y, b0.z + dz);
  }

  /** For every mark and spark of every picture, so it writes the numbers where they belong and makes no lists on the way */
  private quad(field: Field, { r, g, b }: Color, from: number, to: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, x3: number, y3: number, z3: number): void {
    if (this.count >= this.most) return;
    const i = this.count++, n = FIELDS[field], pad = field === 'solid' ? 0.3 : 0.01, { at, colors, uvs } = this;
    const u0 = ((n % SIDE) + pad) / SIDE, u1 = ((n % SIDE) + 1 - pad) / SIDE, v0 = (Math.floor(n / SIDE) + pad) / SIDE, v1 = (Math.floor(n / SIDE) + 1 - pad) / SIDE;
    const p = i * 12, u = i * 8;
    at[p] = x0; at[p + 1] = y0; at[p + 2] = z0; at[p + 3] = x1; at[p + 4] = y1; at[p + 5] = z1;
    at[p + 6] = x2; at[p + 7] = y2; at[p + 8] = z2; at[p + 9] = x3; at[p + 10] = y3; at[p + 11] = z3;
    for (let k = 0, c = i * 16; k < 4; k++, c += 4) { colors[c] = r; colors[c + 1] = g; colors[c + 2] = b; colors[c + 3] = k === 1 || k === 2 ? to : from; }
    uvs[u] = u0; uvs[u + 1] = v0; uvs[u + 2] = u1; uvs[u + 3] = v0; uvs[u + 4] = u1; uvs[u + 5] = v1; uvs[u + 6] = u0; uvs[u + 7] = v1;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
