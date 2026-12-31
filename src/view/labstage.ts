/**
 * For lab.ts of the figures, weapons and movements: shows one object in the light of the game, from all sides. One finger or the mouse
 * turns it, two fingers or the wheel come closer, two fingers or the right button move it. One renderer for everything: a phone has no
 * room for more.
 *
 *   export const items: LabItem[] = [onStage({ id: 'sword', group: 'weapons', length: 0, make: () => loadSword() })];
 */
import { Color, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, type InstancedMesh, type Object3D } from 'three/webgpu';
import type { From, LabItem, Shown } from '../labitem';
import { address } from '../address';
import { moodOf } from './arenas';
import { holed } from './ground';
import { sky, Sun } from './light';
import { arrived } from './models';
import { createRenderer, type AnyRenderer } from './renderer';

export interface OnStage {
  id: string; group: string; length: number;
  /** A new object. With `at` it moves: time in seconds, for every picture. */
  make(shown: Shown): Object3D | Moving | Promise<Object3D | Moving>;
  /** The sand has the hole of a hatch in the middle */
  hole?: boolean;
  /** A gladiator, see LabView */
  wears?: boolean;
  /** Names in public/models/, see LabView */
  models?: readonly string[];
}
export interface Moving { object: Object3D; at(time: number): void; close?(): void }

/** Radians around it and up, metres away and up, degrees that are seen. Whoever is shown looks up the screen. From above as in the game: ten metres of sand. */
interface Look { turn: number; high: number; far: number; aim: number; angle: number }
const ABOVE = Math.PI / 2 - 0.0005, NARROW = 16, WIDE = 32;
const LOOKS: Readonly<Record<From, Look>> = {
  above: { turn: 0, high: ABOVE, far: 5 / Math.tan((NARROW * Math.PI) / 360), aim: 0, angle: NARROW },
  front: { turn: Math.PI, high: 0.12, far: 4.6, aim: 0.95, angle: WIDE },
  side: { turn: Math.PI / 2, high: 0.12, far: 4.6, aim: 0.95, angle: WIDE },
  behind: { turn: 0, high: 0.12, far: 4.6, aim: 0.95, angle: WIDE },
};
const NEAREST = 0.8, FARTHEST = 45;
/** Stays from one movement to the next, so that they can be compared */
const now = { ...LOOKS.side, turn: 2.4, high: 0.45 }, middle = new Vector3(0, now.aim, 0);

let one: Promise<{ canvas: HTMLCanvasElement; renderer: AnyRenderer }> | null = null, size = '';
const start = async (): Promise<{ canvas: HTMLCanvasElement; renderer: AnyRenderer }> => {
  const canvas = document.createElement('canvas');
  return { canvas, renderer: await createRenderer(canvas, address().get('renderer')) };
};

export function onStage({ id, group, length, make, wears, models, hole }: OnStage): LabItem {
  return {
    id, group, length,
    async open(place, shown) {
      const { canvas, renderer } = await (one ??= start()), made = await make(shown), { object, at, close } = 'at' in made ? made : { object: made, at: () => {}, close: undefined };
      const { scene, sun } = sceneOf(object, hole), camera = new PerspectiveCamera(now.angle, 1, 0.05, 100), views = document.createElement('div');
      views.className = 'lab-views';
      views.append(canvas);
      place.replaceChildren(views);
      const stop = new AbortController();
      listen(canvas, camera, stop.signal);
      // Stopped and looked at from one side it is the same picture: drawn for a moment longer, for what comes late, then left alone
      let seen = '', since = 0, drawn = 0;
      return {
        wears, models,
        look(from) { Object.assign(now, LOOKS[from]); middle.set(0, now.aim, 0); },
        at(time) {
          let parts = 0;
          object.traverse(() => { parts++; });
          const what = [time, ...Object.values(now), ...middle.toArray(), shown.path, shown.helmet, arrived.count, parts, views.clientWidth, views.clientHeight, devicePixelRatio].join(' ');
          if (what !== seen) { seen = what; since = performance.now(); drawn = 0; }
          if (drawn > 20 && performance.now() - since > 1000) return;
          drawn++;
          at(time);
          const w = views.clientWidth, h = views.clientHeight, ratio = Math.min(2, devicePixelRatio), next = `${w} ${h} ${ratio}`;
          if (!w || !h) return;
          if (size !== next) { size = next; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); }
          camera.fov = now.angle;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          camera.position.set(Math.sin(now.turn) * Math.cos(now.high), Math.sin(now.high), Math.cos(now.turn) * Math.cos(now.high)).multiplyScalar(now.far).add(middle);
          camera.lookAt(middle);
          sun.fresh();
          void renderer.render(scene, camera);
        },
        close() {
          stop.abort();
          views.remove();
          close?.();
          sun.dispose();
          object.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose(); });
        },
      };
    },
  };
}

/** Fingers and the mouse */
function listen(canvas: HTMLCanvasElement, camera: PerspectiveCamera, signal: AbortSignal): void {
  const down = new Map<number, { x: number; y: number }>(), on = { signal }, right = new Vector3(), up = new Vector3();
  const closer = (much: number): void => { now.far = Math.min(FARTHEST, Math.max(NEAREST, now.far * much)); };
  const move = (dx: number, dy: number): void => {
    const metres = (2 * now.far * Math.tan((now.angle * Math.PI) / 360)) / canvas.clientHeight;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    middle.addScaledVector(right, -dx * metres).addScaledVector(up, dy * metres);
    middle.clamp(LEAST, MOST);
  };
  const two = (): { x: number; y: number; apart: number } | null => {
    const [a, b] = [...down.values()];
    return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) } : null;
  };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), on);
  canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); down.set(e.pointerId, { x: e.clientX, y: e.clientY }); }, on);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(type, (e) => { down.delete(e.pointerId); }, on);
  canvas.addEventListener('pointermove', (e) => {
    const was = down.get(e.pointerId), before = two();
    if (!was) return;
    const dx = e.clientX - was.x, dy = e.clientY - was.y;
    down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const after = two();
    if (before && after) { closer(before.apart / after.apart); move(after.x - before.x, after.y - before.y); return; }
    if (e.buttons & 2) { move(dx, dy); return; }
    now.turn -= dx * 0.008;
    now.high = Math.min(ABOVE, Math.max(-0.1, now.high + dy * 0.008));
  }, on);
  canvas.addEventListener('wheel', (e) => closer(Math.exp(e.deltaY * 0.001)), { ...on, passive: true });
}
const LEAST = new Vector3(-6, 0, -6), MOST = new Vector3(6, 2.5, 6);

function sceneOf(object: Object3D, hole = false): { scene: Scene; sun: Sun } {
  const scene = new Scene(), sun = new Sun(), mood = moodOf('sands');
  scene.background = new Color('#3a2c1e');
  // The light of the game
  scene.environment = sky();
  scene.environmentIntensity = mood.soft;
  sun.shine(mood);
  sun.size(2048);
  sun.cover(0, 0, 9, 7);
  const sand = new Mesh(holed(30, 30, hole ? [{ x: 0, z: 0 }] : []), new MeshStandardMaterial({ color: '#c9a56b', roughness: 1 }));
  sand.receiveShadow = true;
  scene.add(sun, sun.target, sand, object);
  return { scene, sun };
}
