/**
 * The picture. Knows the state and the events, nothing of it changes the rules.
 *   settings.ts what people choose     camera.ts  above, and the last kill     effects.ts  what events look like
 *   ground.ts   sand, blood            arenas/    walls, stands, moods               pen.ts      draws solid things, edges
 *   hatches.ts  boxes from below       closing.ts the open middle gets smaller       covers.ts  dark behind the gates
 */
import { BoxGeometry, Color, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, SphereGeometry, Vector3, type InstancedMesh, type Object3D } from 'three/webgpu';
import { midway, numbers, paceOf, restOf, WEAPONS, wrapDeltaIn, type Arena, type Fighter, type Frame, type Part, type Person, type World } from '../sim';
import { moodOf } from './arenas';
import { solidsOf, Stands } from './arenas/solids';
import { below, Eye, shotAt, type Picture, type Shot } from './camera';
import { Closing } from './closing';
import { Covers } from './covers';
import { Effects } from './effects';
import { createFighter, loadFighters, meetingOf, threatOf, type Figure } from './fighter';
import { Ground } from './ground';
import { Hatches } from './hatches';
import { lasting, type LastingView, type Trouble, type Way } from './lasting';
import { skyOf, Sun } from './light';
import { arrived, modelOf, shape } from './models';
import { closely, doing, drawsWith, note, noteShaders } from '../report';
import { clothOf } from './colors';
import { showGrabs } from './grab';
import { Marks } from './marks';
import { Near } from './near';
import { Pen } from './pen';
import { createRenderer, instead, readable, wayOf } from './renderer';
import { GRADES, settings, Watch, type Quality } from './settings';
import { blended } from './space';
import { slotOf, Things } from './things';
import { Triumph, TRIUMPH } from './triumph';
import { forget, Twins } from './twins';
import { WornOn } from './worn';

export type { Health, LastingView, Way } from './lasting';
export { settings, type Quality } from './settings';

export interface View extends Part {
  /** Where something is on the screen, in pixels of the page, for signs above the picture */
  spot(x: number, y: number, height?: number): { x: number; y: number };
  /** The other way round: which place in the arena is seen at this pixel, so high above the sand. null: none. */
  place(x: number, y: number, height?: number): { x: number; y: number } | null;
  /** All shaders are made and something is seen. Needs a round that is shown, behind a menu for example. */
  readonly ready: Promise<void>;
  /** Calls this for every picture, null: no more. The only loop there should be: the renderer has one of its own that a second one would run next to. */
  loop(picture: ((now: number) => void) | null): void;
  readonly way: Way;
  /** For measuring: what is drawn now, and at which quality */
  readonly now: { quality: Quality; calls: number; triangles: number; textures: number; shapes: number };
  /** Another one takes its place */
  close(): void;
}

const platform = () => modelOf('arena/platform', () => shape([new BoxGeometry(1, 0.16, 1).translate(0, 0.08, 0), 'wood']));
/** Everybody wears another one than their neighbours. The crest has the colour of the player, so it is seen from above. */
const HELMETS = ['helmet', 'helmetFins', 'helmetLow'];
const helmet = (i: number) => modelOf(HELMETS[i % HELMETS.length]!, () => shape([new SphereGeometry(0.17, 12, 8), 'bronze']));

/** So many pictures are drawn before the first one is seen. Seconds: so long it waits for the figures. */
const HIDDEN = 2, PATIENCE = 15;
/** Shields are painted a little brighter than cloth, so that they say from afar whose they are */
const PAINT = new Color();

/** Draws into this element, as large as it is, and begins anew by itself when the graphics device gets lost. lost: what this device has lost today. */
export const createView = async (place: HTMLElement, which: string | undefined, lost: Way | null): Promise<LastingView> =>
  lasting((now, trouble) => createOnce(place, now, trouble), instead, which ?? (lost ? await instead(lost) : ''), lost, which !== undefined);

async function createOnce(place: HTMLElement, which: string, trouble: Trouble): Promise<View> {
  const canvas = document.createElement('canvas');
  place.replaceChildren(canvas);
  const renderer = await createRenderer(canvas, which, trouble), scene = new Scene(), sun = new Sun(), eye = new Eye(), pen = new Pen(scene), watch = new Watch(), effects = new Effects(scene, eye), things = new Things(scene), hatches = new Hatches(scene), closing = new Closing(), covers = new Covers(), triumph = new Triumph(), deadMarks = new Marks(), near = new Near(renderer, scene, eye.camera, pen), worn = new WornOn();
  // Shaders take seconds on a slow computer. They are made ahead and at the side: until then nothing is drawn, and nothing stands still.
  let warm: 'waits' | 'cold' | 'makes' | 'hidden' | 'ready' = 'waits', hidden = 0, coldFor = 0, done = (): void => {};
  const ready = new Promise<void>((resolve) => { done = resolve; });
  void loadFighters().catch(() => {}).then(() => { warm = 'cold'; });
  canvas.style.opacity = '0';
  canvas.style.transition = 'opacity 0.5s';
  const make = async (): Promise<void> => {
    const from = performance.now();
    warm = 'makes';
    drawsWith(wayOf(renderer));
    closely();
    doing('shaders');
    readable(renderer, scene);
    try { await ground!.prepare(renderer); await renderer.compileAsync(scene, eye.camera); } catch (e) { note(`Shaders: ${String(e)}`); /* then they are made with the first picture */ }
    noteShaders('Made ahead');
    note(`${wayOf(renderer)}${which && ` (${which})`}: shaders after ${Math.round(performance.now() - from)} ms`);
    warm = 'hidden';
  };
  // Shadows and what is painted get their shaders only when they are drawn. That happens before anybody sees it as well.
  const shows = (): void => {
    warm = 'ready';
    noteShaders('With the first pictures');
    canvas.style.opacity = '1';
    done();
  };
  // Under and behind everything, where nothing is built
  const nothing = new Mesh(new PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#140c07' }));
  nothing.position.y = -3;
  scene.add(sun, sun.target, nothing, covers.group);

  let arena: Arena | null = null, ground: Ground | null = null, solids = new Group(), stands: Stands | null = null, built = -1, quality: Quality = settings.quality, figures: { figure: Figure; twins: Twins }[] = [], colors: Color[] = [], cloths: Color[] = [];
  let framed = '', drawnSize = '', lastRatio = 0, last: { who: number; by: number; angle: number } | null = null, overFor = 0, pictures = 0;
  let everybody: readonly Person[] = [], realTime = 0;
  const drawn = { calls: 0, triangles: 0 };
  const focus = { x: 0, z: 0 }, matrix = new Matrix4(), spot = new Vector3();

  /** Where the picture sits on the page, from the one measurement that also sets the canvas and the camera */
  let box: Picture = { left: 0, top: 0, width: 0, height: 0 };
  const measurePlace = (): Picture | null => {
    const rect = place.getBoundingClientRect?.(), width = rect ? rect.width : place.clientWidth, height = rect ? rect.height : place.clientHeight;
    return width > 0 && height > 0 ? { left: rect ? rect.left : 0, top: rect ? rect.top : 0, width, height } : null;
  };
  /** Fits camera, frame, covers and stands to the page once per picture, without touching the drawing buffer yet */
  const layout = (): Picture | null => {
    const measured = measurePlace();
    if (!arena || !measured) return null;
    const key = `${arena.id} ${arena.width} ${arena.height} ${measured.left} ${measured.top} ${measured.width} ${measured.height}`;
    if (key === framed) return box;
    framed = key;
    const pic = eye.fit(arena, measured.width, measured.height);
    box = { left: measured.left + pic.left, top: measured.top + pic.top, width: pic.width, height: pic.height };
    Object.assign(canvas.style, { left: `${pic.left}px`, top: `${pic.top}px`, width: `${pic.width}px`, height: `${pic.height}px` });
    covers.build(arena, eye.height);
    stands?.seenFrom(eye.height, eye.camera.aspect);
    return box;
  };
  /** Sets the drawing buffer right before drawing, in the same step, so resizing never shows a blank canvas */
  const sizeBuffer = ({ width: w, height: h }: Picture): void => {
    const { pixels, most } = GRADES[quality], dpr = globalThis.devicePixelRatio || 1;
    const ratio = Math.min(pixels, dpr, Math.sqrt((most * 1e6) / (w * h))), nextSize = `${w} ${h} ${ratio}`;
    if (nextSize === drawnSize) return;
    drawnSize = nextSize;
    if (ratio !== lastRatio) { lastRatio = ratio; renderer.setPixelRatio(ratio); }
    renderer.setSize(w, h, false);
  };

  /** Walls and stands, anew when more models have arrived */
  const build = (): void => {
    built = arrived.count;
    scene.remove(solids, ...(stands ? [stands.group] : []));
    clear(solids);
    if (stands) clear(stands.group);
    solids = solidsOf(arena!);
    stands = new Stands(arena!, GRADES[quality], moodOf(arena!.id).cloth);
    scene.add(solids, stands.group);
    stands.seenFrom(eye.height, eye.camera.aspect);
  };
  const grade = (next: Quality): void => {
    const other = GRADES[next].tiers !== GRADES[quality].tiers;
    quality = next;
    if (other) build(); else stands?.detail(GRADES[quality].bodies);
    sun.size(GRADES[quality].shadows);
  };

  return {
    name: 'picture',
    ready,
    way: wayOf(renderer),
    loop(picture) { void renderer.setAnimationLoop(picture); },
    close() {
      // Its device may be gone already
      void (async () => { await renderer.setAnimationLoop(null); await renderer.dispose(); })().catch(() => {});
    },
    get now() { const { memory } = renderer.info; return { quality, ...drawn, textures: memory.textures, shapes: memory.geometries }; },
    spot(x, y, height = 0) {
      spot.set(x - arena!.width / 2, height, y - arena!.height / 2).project(eye.camera);
      const { left, top, width, height: high } = box.width ? box : (layout() ?? box);
      return { x: left + ((spot.x + 1) / 2) * width, y: top + ((1 - spot.y) / 2) * high };
    },
    place(x, y, height = 0) {
      const { left, top, width, height: high } = box.width ? box : (layout() ?? box);
      return arena && width && high ? below(eye.camera, arena, ((x - left) / width) * 2 - 1, 1 - ((y - top) / high) * 2, height) : null;
    },
    begin(world: World, people: readonly Person[]) {
      const same = arena === world.arena;
      arena = world.arena;
      framed = '';
      if (ground) { scene.remove(ground.mesh); ground.dispose(); }
      const mood = moodOf(arena.id);
      sun.shine(mood);
      scene.background = scene.environment = skyOf(mood);
      scene.environmentIntensity = mood.soft;
      ground = new Ground(arena, mood);
      scene.add(ground.mesh);
      layout();
      if (!same) build();
      everybody = people;
      colors = world.fighters.map((f) => new Color(people.find((p) => p.id === f.person)?.color ?? '#888888'));
      for (const { figure, twins } of figures) leave(figure, twins);
      cloths = colors.map(clothOf);
      figures = cloths.map((c) => { const figure = createFighter(c, Math.random() * 6); scene.add(figure.object); return { figure, twins: new Twins(figure.object, scene) }; });
      near.begin();
      worn.begin(figures.length);
      last = null;
      overFor = 0;
      eye.back();
      eye.next(0, false);
      effects.begin(world, ground, colors);
      things.begin(world, people);
      hatches.begin(world);
      deadMarks.begin();
      closing.begin();
      triumph.begin();
      grade(quality);
    },
    show(frame: Frame) {
      const { world, seconds, slow, events, soon = [] } = frame;
      if (!arena || !ground || world.arena !== arena) return;
      const pic = layout();
      if (!pic) return;
      if (built !== arrived.count) build();
      const next = watch.next(seconds);
      if (next !== quality) grade(next);

      // A shield that holds: whoever is behind it feels it. x, y of the picture are x, z.
      for (const e of events) if (e.type === 'block' && !e.broken) {
        const a = world.fighters[e.by], b = world.fighters[e.who]!, [dx, dy] = a ? wrapDeltaIn(arena, b.x - a.x, b.y - a.y) : [0, 0];
        figures[e.who]?.figure.jar(b, dx, dy);
      }
      // Who dies last is known before the blade is there: the way down begins at once
      for (const e of soon) if (e.type === 'death') last = { who: e.who, by: e.by, angle: e.angle };
      for (const e of events) if (e.type === 'death') { last = { who: e.who, by: e.by, angle: e.angle }; stands!.cheer(e.x - arena.width / 2, e.y - arena.height / 2, world.phase === 'over'); }
      if (world.phase === 'over') {
        overFor += seconds;
        if (overFor === seconds && last) eye.ride(shotOf(world, last));
        // Back up in time, so that the next round begins from above
        triumph.next(frame, last?.who, (i) => drawnAt(i, frame), (i) => figures[i]!.figure.chest, eye);
        eye.aside = triumph.aside;
        if (overFor > TRIUMPH.until && !triumph.stays) eye.back();
      }
      const above = !eye.close;
      eye.next(seconds, settings.shake);
      const k = eye.close, bodies = figures.map(({ figure }) => figure), fine = GRADES[quality].near;
      // Which gladiators are seen is decided on the way down, for the whole shot. Whatever they need is made while nobody fights.
      near.next(bodies, cloths, fine && warm === 'ready', !k && (world.phase === 'rise' || everybody.every((p) => p.bot)));
      if (!k) near.close(false, bodies);
      if (k && above) near.close(fine && near.ready(bodies), bodies);
      worn.next(world, events, seconds);
      covers.show(k);
      if (k > 0) {
        // Closer: the shadows of a smaller piece of ground, so they are sharper
        const near = Math.min(1, k * 1.4), focus = eye.middle, wide = arena.width + 3, high = arena.height + 3;
        sun.cover(focus.x * near, focus.z * near, wide + (13 - wide) * near, high + (13 - high) * near);
      } else sun.whole(arena);

      if (k > 0 || ++pictures % GRADES[quality].every === 0) sun.fresh();

      const time = seconds * slow;
      pen.begin();
      effects.first(frame, eye.camera, GRADES[quality].particles);
      if (closing.show(frame, effects.ground, effects.air, 1 - Math.min(1, k * 3))) stands!.rise();
      hatches.next(frame, (...where) => effects.dust(...where));
      const seen = world.fighters.map((f, i) => midway(arena!, frame.before.fighters[i], f, frame.blend));
      world.fighters.forEach((f, i) => fighter(f, i, frame, seen, time));
      hatches.draw(pen);
      things.show(frame, { pen, ground: effects.ground, air: effects.air, on: (t) => hatches.on(t) }, bodies);
      bodies.forEach((figure, i) => near.mark(figure, (kind) => (kind === 'blood' && !settings.blood ? 0 : worn.of(i, kind))));
      effects.burn(stands!.fires);
      // Above everything else on the sand, also above the night
      showGrabs(world, everybody, colors, effects);
      deadMarks.show(frame, everybody, colors, effects, realTime += seconds);
      effects.last();
      pen.end();
      stands!.bars.visible = k > 0;
      stands!.next(seconds, quality === 'low', k === 0 && warm === 'ready', warm === 'ready' ? eye.camera : null);
      // A model that never arrives is no reason to show nothing at all
      if (warm === 'cold' && (figures.every(({ figure }) => figure.ready) || (coldFor += seconds) > PATIENCE)) void make();
      if (warm !== 'ready' && warm !== 'hidden') return;
      sizeBuffer(pic);
      ground.paint(renderer);
      void renderer.render(scene, eye.camera);
      const { render } = renderer.info;
      drawn.calls = (render as { drawCalls?: number }).drawCalls ?? render.calls;
      drawn.triangles = render.triangles;
      if (warm === 'hidden' && ++hidden >= HIDDEN) shows();
    },
  };

  /** Where somebody is in this picture */
  function drawnAt(i: number, { world, before, blend }: Frame): { x: number; y: number; angle: number } { return effects.held(i, blended(arena!, before.fighters[i], world.fighters[i]!, blend)); }
  /** seen: everybody as they are in this picture. Whoever looks at somebody from there and takes them from the step sees them come and go. */
  function fighter(sure: Fighter, i: number, frame: Frame, seen: readonly Fighter[], slowed: number): void {
    const { world, meets } = frame, pace = paceOf(frame.slow), won = triumph.shown(sure), f = won?.f ?? seen[i]!, at = won?.at ?? drawnAt(i, frame), time = won?.seconds ?? slowed, x = at.x - arena!.width / 2, z = at.y - arena!.height / 2;
    pen.at(arena!, at.x, at.y);
    let rise = 0;
    if (world.phase === 'rise') {
      const since = Math.max(0, world.time - restOf(frame)), t = Math.min(1, since / (numbers.RISE * 0.7)), up = t * t * (3 - 2 * t);
      rise = -2.1 * (1 - up);
      if (up < 1 || since < numbers.RISE) pen.draw(platform(), matrix.makeTranslation(x, rise - 0.12 - Math.max(0, since - numbers.RISE * 0.8) * 0.4, z));
    }
    const { figure, twins } = figures[i]!;
    figure.show(f, { x, z, turn: -at.angle - Math.PI / 2, rise }, time, restOf(frame), { pace, wins: won?.wins, other: figures[f.other]?.figure, seen, thrown: world.things.some((t) => t.into === i), enemy: enemyOf(seen, f), meets: won ? null : meets && meetingOf(arena!, meets, seen, i, at, restOf(frame), pace), threat: won || !meets ? null : threatOf(arena!, meets, seen, i, restOf(frame), pace) });
    twins.show(arena!, at.x, at.y);
    if (figure.ready) pen.draw(helmet(i), figure.head, cloths[i], figure.crest);
    const paint = PAINT.copy(cloths[i]!).multiplyScalar(1.4);
    const [left, right] = f.holds, heavy = !!left && WEAPONS[left].hands === 2;
    if (left && !heavy) pen.draw(slotOf(left), figure.hands[0], left.endsWith('Shield') ? paint : cloths[i]);
    if (right) pen.draw(slotOf(right), figure.hands[1], right.endsWith('Shield') ? paint : cloths[i]);
    effects.fighter(f, x, z, at.angle, rise, pen.copies);
  }
  /** Where the nearest one who still fights is, radians as the figures turn */
  function enemyOf(seen: readonly Fighter[], f: Fighter): number | null {
    let near = 64, angle: number | null = null;
    for (const o of seen) {
      if (o.id === f.id || o.state === 'dead') continue;
      const [dx, dy] = wrapDeltaIn(arena!, o.x - f.x, o.y - f.y), far = dx * dx + dy * dy;
      if (far < near) { near = far; angle = -Math.atan2(dy, dx) - Math.PI / 2; }
    }
    return angle;
  }
  function leave(figure: Figure, twins: Twins): void {
    twins.close();
    scene.remove(figure.object);
    forget(figure.object);
    figure.dispose();
  }
  /** Whoever is hit is in the middle and falls away from the blow: on one side then stands who did it, or the weapon comes in. Across the hit. */
  function shotOf(world: World, { who, by, angle }: { who: number; by: number; angle: number }): Shot {
    const a = world.fighters[who]!, b = world.fighters[by], cx = arena!.width / 2, cy = arena!.height / 2;
    const [dx, dy] = b && b !== a ? wrapDeltaIn(arena!, b.x - a.x, b.y - a.y) : [9, 9], near = Math.hypot(dx, dy) < 4;
    focus.x = a.x - cx + (near ? dx * 0.15 : -Math.cos(angle) * 0.2);
    focus.z = a.y - cy + (near ? dy * 0.15 : -Math.sin(angle) * 0.2);
    return shotAt(arena!, focus.x, focus.z, near ? Math.atan2(dy, dx) : angle);
  }
}

/** Gives the memory of the instances back. Shapes and materials belong to the models. */
function clear(group: Object3D): void {
  group.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose(); });
}
