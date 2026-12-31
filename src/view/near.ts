/**
 * For the camera that is close, after the last kill and for the winner: a fine gladiator with pictures of its own, and fine things in the
 * hands. From above nobody would see a difference, so there everything stays as it is.
 *
 * It comes in the background once something is seen, and gets ready while nobody fights: one small step for each picture. Which of the two is
 * drawn is decided when the camera begins to go down and holds until it is back up, so nothing ever changes in the middle of a shot.
 * Whatever is missing, cannot be loaded or is not wanted at this quality: the gladiator of today stands there.
 */
import { ImageBitmapLoader, InstancedMesh, MeshStandardMaterial, Object3D, SRGBColorSpace, Texture, type Camera, type Color, type Material, type Scene, type SkinnedMesh } from 'three/webgpu';
import type { Figure } from './fighter';
import { fineBody, makeBones, makeFine, makeLayer, type Piece, type Shape } from './fighter/model';
import { closeModel, type Model } from './models';
import type { Pen } from './pen';
import type { AnyRenderer } from './renderer';
import { forget } from './twins';

/** The one place that says which gladiator is seen close by: A, B or C, a file in public/models/versions/fighter/ (docs/style.md) */
export const FIGURE: 'A' | 'B' | 'C' = 'A';

const BODIES = import.meta.glob<string>('/public/models/versions/fighter/[A-C].glb', { query: '?url', import: 'default', eager: true });
/** What fits this gladiator only: `A-blood-skin.webp`, for each set of pictures it has */
const LAYERS = import.meta.glob<string>('/public/models/versions/fighter/*.webp', { query: '?url', import: 'default', eager: true });
/** Things for close by: public/models/versions/<name>/near.glb */
const THINGS = import.meta.glob<string>('/public/models/versions/*/near.glb', { query: '?url', import: 'default', eager: true });
const nameOf = (path: string): string => path.split('/').slice(-2)[0]!;

/** sand, blood of others, and the own from a blow in front or from behind (worn.ts) */
export const KINDS = ['sand', 'blood', 'wound', 'behind'] as const;
export type Kind = (typeof KINDS)[number];
const PIECES: readonly Piece[] = ['skin', 'gear'];

/** How rough blood is */
const WET = 0.33;

/** Lets everything else have its turn. Not a picture: a page behind another one has none. */
const pause = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

async function layer(kind: Kind, piece: Piece): Promise<Texture | null> {
  const file = LAYERS[`/public/models/versions/fighter/${FIGURE}-${kind}-${piece}.webp`];
  if (!file) return null;
  const texture = new Texture(await new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).loadAsync(file));
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
const picturesOf = (materials: readonly Material[]): Texture[] => [...new Set(materials.flatMap((m) => Object.values(m).filter((v): v is Texture => v instanceof Texture)))];

/** What there is to lie on a gladiator, and what lies on one of them */
interface Layer { kind: Kind; piece: Piece; texture: Texture }
interface Worn { mesh: SkinnedMesh; material: MeshStandardMaterial; kind: Kind }

export class Near {
  private state: 'waits' | 'loads' | 'steps' | 'ready' = 'waits';
  private readonly steps: (() => unknown)[] = [];
  private busy = false;
  private body: Shape | null = null;
  private readonly layers: Layer[] = [];
  private readonly worn = new Map<Figure, Worn[]>();
  /** Drawn for the first time in this picture, without a single triangle: what it needs is there then */
  private trying: Figure | null = null;
  private seen = false;

  constructor(private readonly renderer: AnyRenderer, private readonly scene: Scene, private readonly camera: Camera, private readonly pen: Pen) {}

  /** Another round: nobody of the last one is there any more */
  begin(): void { this.worn.clear(); this.trying = null; this.whole(true); this.close(false, []); }

  /** Before a picture. wanted: at this quality. calm: nobody would feel it if this picture took a little longer. */
  next(figures: readonly Figure[], colors: readonly Color[], wanted: boolean, calm: boolean): void {
    if (this.trying) { this.trying.closely(false); this.trying = null; this.whole(true); }
    if (!wanted) return;
    if (this.state === 'waits') { this.state = 'loads'; void this.load().then(() => { this.state = 'steps'; }, () => { /* then it stays as it is */ }); }
    if (!calm || this.seen || this.busy || (this.state !== 'steps' && this.state !== 'ready')) return;
    const step = this.steps.shift();
    if (step) {
      this.busy = true;
      void (async () => { try { await step(); } catch { /* it is made when it is seen */ } this.busy = false; })();
      return;
    }
    this.state = 'ready';
    const i = figures.findIndex((f) => f.ready && !this.worn.has(f));
    if (i >= 0) this.dress(figures[i]!, colors[i]!);
  }
  /** Everybody could be seen from close by at once */
  ready(figures: readonly Figure[]): boolean { return this.state === 'ready' && !this.trying && figures.every((f) => this.worn.has(f)); }

  /** Which of the two is drawn from now on */
  close(on: boolean, figures: readonly Figure[]): void {
    if (on === this.seen) return;
    this.seen = this.pen.near = on;
    for (const f of figures) f.closely(on);
  }
  /** How much of it is on somebody, 0 to 1 */
  mark(figure: Figure, much: (kind: Kind) => number): void {
    if (figure === this.trying) return;
    for (const { mesh, material, kind } of this.worn.get(figure) ?? []) {
      const some = Math.min(1, much(kind));
      // Sand gets thicker. Of blood each splash has a limit from which on it is there, all of it and with a sharp edge.
      if (kind === 'sand') material.opacity = Math.sqrt(some); else material.alphaTest = Math.max(0.01, 1 - some);
      mesh.visible = this.seen && some > 0.01;
    }
  }

  private async load(): Promise<void> {
    const body = await fineBody(BODIES[`/public/models/versions/fighter/${FIGURE}.glb`]!, pause);
    for (const kind of KINDS) for (const piece of PIECES) { const texture = await layer(kind, piece).catch(() => null); if (texture) this.layers.push({ kind, piece, texture }); }
    const models: Model[] = [];
    for (const [path, file] of Object.entries(THINGS)) { const model = await closeModel(nameOf(path), file); if (model) models.push(model); await pause(); }
    const looks = models.flatMap(({ looks }) => (looks ? [looks.plain, looks.team] : []));
    for (const texture of new Set([...picturesOf([...body.materials!, ...looks]), ...this.layers.map((l) => l.texture)])) this.steps.push(() => { this.renderer.initTexture(texture); });
    this.steps.push(() => this.compile(body, models[0]));
    for (const model of models) this.steps.push(() => { this.pen.prepare(model); });
    this.body = body;
  }
  /** Shaders are made at the side, before anything is drawn with them */
  private async compile(body: Shape, thing: Model | undefined): Promise<void> {
    const group = new Object3D(), bones = makeBones(), looks = thing?.looks, white = this.pen.white;
    group.add(makeFine(body, bones, white));
    if (body.parts) for (const l of this.layers) group.add(this.layerOf(body.parts, bones, l).mesh);
    for (const [geometry, material] of looks ? [[thing.plain, looks.plain], [thing.team, looks.team]] as const : []) if (geometry) {
      const mesh = new InstancedMesh(geometry, material, 1);
      if (material === looks!.team) mesh.setColorAt(0, white);
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    try { await this.renderer.compileAsync(group, this.camera, this.scene); } finally { forget(group); bones.dispose(); }
  }
  private layerOf(parts: NonNullable<Shape['parts']>, bones: Parameters<typeof makeLayer>[1], { kind, piece, texture }: Layer): Worn {
    const part = parts[piece], sand = kind === 'sand';
    const material = new MeshStandardMaterial({
      map: texture, normalMap: part.look.normalMap, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      // Blood is wet and thick: nothing shines through
      ...(sand ? { roughness: 1, transparent: true, opacity: 0, depthWrite: false } : { roughness: WET, alphaTest: 1, alphaToCoverage: true }),
    });
    return { mesh: makeLayer(part, bones, material), material, kind };
  }
  private dress(figure: Figure, color: Color): void {
    const { body } = this, worn: Worn[] = [];
    if (!body) return;
    figure.dress((bones) => {
      if (body.parts) for (const l of this.layers) worn.push(this.layerOf(body.parts, bones, l));
      return [makeFine(body, bones, color), ...worn.map(({ mesh }) => mesh)];
    });
    this.worn.set(figure, worn);
    this.whole(false);
    figure.closely(true, true);
    this.trying = figure;
  }
  /** All share one shape: nothing of it is drawn, or all of it */
  private whole(on: boolean): void {
    this.body?.geometry.setDrawRange(0, on ? Infinity : 0);
    for (const { geometry, from, long } of Object.values(this.body?.parts ?? {})) geometry.setDrawRange(from, on ? long : 0);
  }
}
