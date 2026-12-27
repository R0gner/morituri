/**
 * For lab.ts of the figures, weapons and movements: shows one object from above at the size of the game (left, 90 pixels for a
 * metre) and from close by (right, turned by dragging, nearer and farther with the wheel).
 *
 *   export const items: LabItem[] = [onStage({ id: 'sword', group: 'weapons', length: 0, make: () => loadSword() })];
 */
import { Color, Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, type Object3D } from 'three/webgpu';
import type { LabItem } from '../labitem';
import { address } from '../address';
import { moodOf } from './arenas';
import { sky, Sun } from './light';
import { createRenderer, type AnyRenderer } from './renderer';

const PIXELS_PER_METRE = 90;

export interface OnStage {
  id: string; group: string; length: number;
  /** A new object. With `at` it moves: time in seconds, for every picture. */
  make(): Object3D | Moving | Promise<Object3D | Moving>;
}
export interface Moving { object: Object3D; at(time: number): void }

interface Side { canvas: HTMLCanvasElement; renderer: AnyRenderer; size: string }
/** One pair for all: a browser allows only a few */
let sides: Promise<[Side, Side]> | null = null;
const side = async (): Promise<Side> => {
  const canvas = document.createElement('canvas');
  return { canvas, renderer: await createRenderer(canvas, address().get('renderer')), size: '' };
};

export function onStage({ id, group, length, make }: OnStage): LabItem {
  return {
    id, group, length,
    async open(place) {
      sides ??= Promise.all([side(), side()]);
      const [above, near] = await sides, made = await make(), { object, at } = 'at' in made ? made : { object: made, at: () => {} };
      const { scene, suns } = sceneOf(object), top = new OrthographicCamera(), camera = new PerspectiveCamera(35, 1, 0.05, 100);
      const views = document.createElement('div');
      views.className = 'lab-views';
      views.append(above.canvas, near.canvas);
      place.replaceChildren(views);
      top.position.set(0, 20, 0);
      top.up.set(0, 0, -1);
      top.lookAt(0, 0, 0);

      let turn = 0.7, high = 0.5, far = 4;
      const stop = new AbortController(), on = { signal: stop.signal };
      near.canvas.addEventListener('pointerdown', (e) => near.canvas.setPointerCapture(e.pointerId), on);
      near.canvas.addEventListener('pointermove', (e) => {
        if (!e.buttons) return;
        turn -= e.movementX * 0.01;
        high = Math.min(1.5, Math.max(-0.2, high + e.movementY * 0.01));
      }, on);
      near.canvas.addEventListener('wheel', (e) => { far = Math.min(20, Math.max(0.5, far * Math.exp(e.deltaY * 0.001))); }, { ...on, passive: true });

      return {
        at(time) {
          at(time);
          const w = views.clientWidth / 2, h = views.clientHeight;
          if (!w || !h) return;
          for (const s of [above, near]) {
            const size = `${w} ${h} ${devicePixelRatio}`;
            if (s.size === size) continue;
            s.size = size;
            s.renderer.setPixelRatio(devicePixelRatio);
            s.renderer.setSize(w, h, false);
          }
          Object.assign(top, { left: -w / 2 / PIXELS_PER_METRE, right: w / 2 / PIXELS_PER_METRE, top: h / 2 / PIXELS_PER_METRE, bottom: -h / 2 / PIXELS_PER_METRE });
          top.updateProjectionMatrix();
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          camera.position.set(Math.sin(turn) * Math.cos(high) * far, 0.9 + Math.sin(high) * far, Math.cos(turn) * Math.cos(high) * far);
          camera.lookAt(0, 0.9, 0);
          // Each renderer has a sun of its own: they cannot share a shadow
          for (const [i, s, c] of [[0, above, top], [1, near, camera]] as const) {
            suns.forEach((sun, k) => { sun.visible = k === i; });
            suns[i]!.fresh();
            s.renderer.render(scene, c);
          }
        },
        close() { stop.abort(); views.remove(); },
      };
    },
  };
}

function sceneOf(object: Object3D): { scene: Scene; suns: Sun[] } {
  const scene = new Scene(), suns = [new Sun(), new Sun()];
  scene.background = new Color('#3a2c1e');
  // The light of the game
  scene.environment = sky();
  scene.environmentIntensity = moodOf('sands').soft;
  for (const sun of suns) { sun.shine(moodOf('sands')); sun.size(2048); sun.cover(0, 0, 9, 7); }
  const sand = new Mesh(new PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#c9a56b', roughness: 1 }));
  sand.receiveShadow = true;
  scene.add(...suns, ...suns.map((sun) => sun.target), sand, object);
  return { scene, suns };
}
