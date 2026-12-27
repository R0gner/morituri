/**
 * For lab.ts of the figures, weapons and movements: shows one object from above at the size of the game (left, 90 pixels for a
 * metre) and from close by (right, turned by dragging, nearer and farther with the wheel).
 *
 *   export const items: LabItem[] = [onStage({ id: 'sword', group: 'weapons', length: 0, make: () => loadSword() })];
 */
import { Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, type Object3D } from 'three/webgpu';
import type { LabItem } from '../labitem';
import { address } from '../address';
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
      const scene = sceneOf(object), top = new OrthographicCamera(), camera = new PerspectiveCamera(35, 1, 0.05, 100);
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
          above.renderer.render(scene, top);
          near.renderer.render(scene, camera);
        },
        close() { stop.abort(); views.remove(); },
      };
    },
  };
}

function sceneOf(object: Object3D): Scene {
  const scene = new Scene(), sun = new DirectionalLight('#ffd9a0', 4);
  scene.background = new Color('#3a2c1e');
  sun.position.set(-5, 5, -3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 });
  const sand = new Mesh(new PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#c9a56b', roughness: 1 }));
  sand.receiveShadow = true;
  scene.add(sun, new HemisphereLight('#cfe0ff', '#8a6a40', 1.2), sand, object);
  return scene;
}
