/**
 * Only for choosing a fine gladiator (#80): one version in one pose, in the light, the arena and from the camera of the picture after a
 * kill, drawn by the renderer of the game. tools/near/shots.mjs opens it and takes the pictures.
 */
import { Color, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene, SkinnedMesh, SphereGeometry, Vector3 } from 'three/webgpu';
import { arenaOf } from '../../src/sim';
import { restOf, midway, remember, numbers } from '../../src/sim';
import { Landing } from '../../src/landing';
import { moodOf } from '../../src/view/arenas';
import { solidsOf, Stands } from '../../src/view/arenas/solids';
import { clothOf } from '../../src/view/colors';
import { createFighter } from '../../src/view/fighter';
import { DEMOS, step, worldOf } from '../../src/view/fighter/lab';
import { skyOf, Sun } from '../../src/view/light';
import { arrived, modelOf, shape } from '../../src/view/models';
import { Near, type Kind } from '../../src/view/near';
import { Pen } from '../../src/view/pen';
import { createRenderer } from '../../src/view/renderer';
import { GRADES } from '../../src/view/settings';
import { slotOf } from '../../src/view/things';
import { firstOf, take, takenOf, versions } from '../../src/view/versions';

/** worn: what a round has left (src/view/worn.ts), with the gladiator that near.ts has. round: radians from which side, aim: how high it looks, far: metres, angle: degrees that are seen */
interface Wish { version: string | null; pose: string; time: number; round: number; high?: number; far?: number; aim?: number; angle?: number; count?: number; times?: number; width: number; height: number; ratio?: number; helmet?: string | null; color?: string; worn?: Partial<Record<Kind, number>> }
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

async function draw(wish: Wish): Promise<{ first: number; each: number; triangles: number; calls: number }> {
  const { version, pose, time, round, high = 0.2, far = 4.4, aim = 1.05, angle = 32, count = 1, times = 0, width, height, ratio = 1, helmet = 'helmet', color = '#d8402f', worn } = wish;
  // With a fine gladiator everything else is fine as well, where there is something
  await Promise.all([...versions.keys()].map((name) => take(name, name === 'fighter' ? version : version ? firstOf(name) : null)));
  // Otherwise it would be the one of the game, under another name
  if (takenOf('fighter') !== version) throw new Error(`There is no version ${version}`);
  const canvas = document.createElement('canvas'), renderer = await createRenderer(canvas, 'webgl'), scene = new Scene(), mood = moodOf('sands'), sun = new Sun(), cloth = clothOf(new Color(color));
  document.body.replaceChildren(canvas);
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height);
  scene.background = scene.environment = skyOf(mood);
  scene.environmentIntensity = mood.soft;
  sun.shine(mood);
  sun.size(2048);
  sun.cover(0, 0, 13, 13);
  const demo = DEMOS.find((d) => d.id === pose)!.what, arena = arenaOf('sands', 4), sand = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: new Color('#9b8566'), roughness: 1 }));
  sand.receiveShadow = true;
  scene.add(sun, sun.target, sand);
  const head = modelOf(helmet ?? 'helmet', () => shape([new SphereGeometry(0.17, 12, 8), 'bronze']));
  let there: Group[] = [], built = -1;
  const surround = (): void => {
    built = arrived.count;
    scene.remove(...there);
    const stands = new Stands(arena, GRADES.high, mood.cloth);
    stands.bars.visible = true;
    scene.add(...(there = [solidsOf(arena), stands.group]));
    stands.seenFrom(4, width / height);
  };
  surround();
  const pen = new Pen(scene), world = worldOf(demo), figures = Array.from({ length: count }, () => createFighter(cloth)), landing = new Landing();
  for (const f of figures) scene.add(f.object);
  for (let i = 0; i < 400 && !figures.every((f) => f.ready); i++) await wait(50);
  let before = remember(world), hands: () => void = () => {};
  const steps = Math.ceil(time / numbers.STEP);
  while (world.step < steps) {
    before = remember(world);
    step(demo, world);
    const frame = landing.next({ world, before, blend: 1, slow: 1, seconds: numbers.STEP, events: world.events }), f = frame.world.fighters[0]!;
    figures.forEach((figure, i) => figure.show(midway(world.arena, frame.before.fighters[0], f, 1), { x: f.x - 6 + (i % 4) * 1.1 - (count > 1 ? 1.65 : 0), z: f.y - 6 - Math.floor(i / 4) * 1.3, turn: -f.angle - Math.PI / 2, rise: 0 }, numbers.STEP, restOf(frame), { wins: demo.wins ? { way: demo.wins, since: world.step * numbers.STEP } : null }));
    hands = () => {
      pen.begin();
      pen.copies = [[0, 0]];
      for (const figure of figures) {
        if (helmet) pen.draw(head, figure.head, cloth, figure.crest);
        const [left, right] = f.holds;
        if (left && left !== right) pen.draw(slotOf(left), figure.hands[0], left.endsWith('Shield') ? cloth.clone().multiplyScalar(1.4) : cloth);
        if (right) pen.draw(slotOf(right), figure.hands[1], cloth);
      }
      pen.end();
    };
  }
  hands();
  for (let calm = 0, last = -1; calm < 6; await wait(100)) { calm = last === arrived.count ? calm + 1 : 0; last = arrived.count; }
  if (built !== arrived.count) surround();
  hands();
  const f = world.fighters[0]!, middle = new Vector3(f.x - 6, aim, f.y - 6), camera = new PerspectiveCamera(angle, width / height, 0.2, 100);
  camera.position.set(Math.sin(round) * Math.cos(high), Math.sin(high), Math.cos(round) * Math.cos(high)).multiplyScalar(far).add(middle);
  camera.lookAt(middle);
  camera.updateMatrixWorld();
  if (worn) {
    const near = new Near(renderer, scene, camera, pen);
    for (let i = 0; i < 900 && !near.ready(figures); i++) { near.next(figures, figures.map(() => cloth), true, true); await wait(2); }
    near.close(true, figures);
    for (const figure of figures) near.mark(figure, (kind) => worn[kind] ?? 0);
    hands();
  }
  const gl = canvas.getContext('webgl2')!, pixel = new Uint8Array(4), one = async (): Promise<number> => { const from = performance.now(); sun.fresh(); await renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); return performance.now() - from; };
  const first = await one(), all: number[] = [];
  for (let i = 0; i < times; i++) all.push(await one());
  all.sort((a, b) => a - b);
  let triangles = 0;
  figures[0]!.object.traverse((o) => { if (o instanceof SkinnedMesh) triangles += o.geometry.index!.count / 3; });
  return { first, each: all[all.length >> 1] ?? 0, triangles, calls: renderer.info.render.calls };
}
Object.assign(window, { draw });
