/** The picture. For now sand, light and simple shapes: everything else comes with issue #3. */
import { BoxGeometry, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Scene } from 'three/webgpu';
import { numbers, type Arena, type Frame, type Part, type Person, type World } from '../sim';
import { createRenderer } from './renderer';
import { blended, put } from './space';

const VIEW_ANGLE = 30, MARGIN = 0.5;

/** Draws into this element, as large as it is */
export async function createView(place: HTMLElement, which = ''): Promise<Part> {
  const canvas = document.createElement('canvas');
  place.replaceChildren(canvas);
  const renderer = await createRenderer(canvas, which), camera = new PerspectiveCamera(VIEW_ANGLE, 1, 0.5, 200);
  let scene = new Scene(), fighters: Group[] = [], arena: Arena | null = null;

  // Straight above the middle, and all of the arena fits
  const fit = (): void => {
    if (!arena || !place.clientWidth || !place.clientHeight) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(place.clientWidth, place.clientHeight, false);
    camera.aspect = place.clientWidth / place.clientHeight;
    const high = Math.max(arena.height + MARGIN, (arena.width + MARGIN) / camera.aspect);
    camera.position.set(0, high / 2 / Math.tan((VIEW_ANGLE * Math.PI) / 360), 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(fit).observe(place);

  return {
    begin(world: World, people: readonly Person[]) {
      release(scene);
      arena = world.arena;
      scene = sceneOf(arena);
      fighters = world.fighters.map((f) => fighterOf(people.find((p) => p.id === f.person)?.color ?? '#888888'));
      scene.add(...fighters);
      fit();
    },
    show({ world, before, blend }: Frame) {
      for (const f of world.fighters) put(fighters[f.id]!, world.arena, blended(world.arena, before.fighters[f.id], f, blend));
      renderer.render(scene, camera);
    },
  };
}

function sceneOf(arena: Arena): Scene {
  const scene = new Scene();
  scene.background = new Color('#1c130c');
  const sun = new DirectionalLight('#ffd9a0', 4), reach = arena.width * 0.6;
  sun.position.set(-14, 12, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 60 });
  const sand = new Mesh(new PlaneGeometry(arena.width, arena.height).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#c9a56b', roughness: 1 }));
  sand.receiveShadow = true;
  scene.add(sun, new HemisphereLight('#cfe0ff', '#8a6a40', 1.2), sand);
  const stone = new MeshStandardMaterial({ color: '#9a8f80', roughness: 0.9 });
  for (const w of arena.walls) solid(new BoxGeometry(w.width, 2, w.height), w.x + w.width / 2, w.y + w.height / 2);
  for (const c of arena.columns) solid(new CylinderGeometry(c.radius, c.radius, 3, 24), c.x, c.y);
  function solid(geometry: BoxGeometry | CylinderGeometry, x: number, y: number): void {
    const mesh = new Mesh(geometry, stone);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(x - arena.width / 2, 1, y - arena.height / 2);
    scene.add(mesh);
  }
  return scene;
}

function fighterOf(color: string): Group {
  const group = new Group(), material = new MeshStandardMaterial({ color, roughness: 0.7 }), skin = new MeshStandardMaterial({ color: '#c08a5e', roughness: 0.8 });
  const body = new Mesh(new CylinderGeometry(numbers.RADIUS * 0.8, numbers.RADIUS, 1.5, 24), material), head = new Mesh(new BoxGeometry(0.25, 0.3, 0.4), skin);
  body.position.y = 0.75;
  head.position.set(0, 1.65, -0.12);
  for (const m of [body, head]) m.castShadow = m.receiveShadow = true;
  group.add(body, head);
  return group;
}

/** Gives the memory of the graphics chip back */
function release(scene: Scene): void {
  scene.traverse((o) => {
    if (o instanceof DirectionalLight) o.dispose();
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    o.material.dispose();
  });
}
