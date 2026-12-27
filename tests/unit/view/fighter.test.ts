/** The gladiators: the skeleton is that of the model, feet stay where they stand, and eight of them cost little */
import { readFileSync } from 'node:fs';
import { Color, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { createWorld, emptyInput, numbers, stepWorld, strikeOf, WEAPON_KINDS, WEAPONS, type Arena, type WeaponKind, type World } from '../../../src/sim';
import { NAMES, RESTS } from '../../../src/view/fighter/bones';
import { FINGER_NAMES, FINGER_RESTS, fingersAt, PER_HAND, RELAXED, type Hands } from '../../../src/view/fighter/fingers';
import { actOf, Figure, gripOf } from '../../../src/view/fighter/figure';
import { newPose, sample, turnOf, type Pose } from '../../../src/view/fighter/pose';
import { handIn, HITS } from '../../../src/view/fighter/touch';

// The movements need no model
vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

const ARENA: Arena = { id: 'test', width: 60, height: 60, walls: [], columns: [], places: Array.from({ length: 8 }, (_, i) => ({ x: 10 + i * 5, y: 30 })), boxes: [] };
function begin(people: number): World {
  const world = createWorld({ arena: ARENA, people: Array.from({ length: people }, (_, i) => `p${i}`), seed: 1 });
  world.phase = 'fight';
  world.nextBox = world.nextSpear = Infinity;
  for (const f of world.fighters) f.state = 'free';
  return world;
}
const spot = (f: { x: number; y: number; angle: number }) => ({ x: f.x, z: f.y, turn: -f.angle - Math.PI / 2, rise: 0 });

test('the joints are where the model has them', () => {
  const data = readFileSync('public/models/fighter.glb'), json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString()) as { nodes: { name: string; translation?: [number, number, number]; rotation?: [number, number, number, number]; children?: number[] }[] };
  const places = new Map<string, Vector3>();
  const walk = (i: number, from: Matrix4): void => {
    const n = json.nodes[i]!, m = from.clone().multiply(new Matrix4().compose(new Vector3(...(n.translation ?? [0, 0, 0])), new Quaternion(...(n.rotation ?? [0, 0, 0, 1])), new Vector3(1, 1, 1)));
    places.set(n.name, new Vector3().setFromMatrixPosition(m));
    n.children?.forEach((c) => walk(c, m));
  };
  const inside = new Set(json.nodes.flatMap((n) => n.children ?? []));
  json.nodes.forEach((_, i) => { if (!inside.has(i)) walk(i, new Matrix4()); });
  const all = [...RESTS, ...FINGER_RESTS];
  [...NAMES, ...FINGER_NAMES].forEach((name, i) => expect(places.get(name)!.distanceTo(all[i]!), name).toBeLessThan(0.002));
});

test('a foot on the sand does not slide, in any direction', () => {
  for (let way = 0; way < 8; way++) {
    const world = begin(1), f = world.fighters[0]!, figure = new Figure(new Color());
    f.holds = [null, 'sword'];
    const last = [new Vector3(), new Vector3()], a = (way * Math.PI) / 4;
    let worst = 0;
    for (let step = 0; step < 150; step++) {
      stepWorld(world, [{ ...emptyInput(), moveX: Math.cos(a), moveY: Math.sin(a), lookX: 1 }]);
      figure.show(f, spot(f), numbers.STEP);
      const bones = (figure as unknown as { bones: { bones: { matrixWorld: { elements: number[] } }[] } }).bones.bones;
      [17, 21].forEach((joint, side) => {
        const e = bones[joint]!.matrixWorld.elements, ball = new Vector3(e[12], e[13], e[14]);
        if (step > 40 && ball.y < 0.018 && last[side]!.y < 0.018) worst = Math.max(worst, Math.hypot(ball.x - last[side]!.x, ball.z - last[side]!.z));
        last[side]!.copy(ball);
      });
    }
    expect(worst, `direction ${way}`).toBeLessThan(0.02);
  }
});

test('nothing breaks, whatever is held and done', () => {
  for (const kind of [...WEAPON_KINDS, null]) for (const hand of [0, 1] as const) {
    const world = begin(2), [f, o] = world.fighters, figures = [new Figure(new Color()), new Figure(new Color())];
    f!.holds = kind && ['greatsword', 'halberd', 'longSpear'].includes(kind) ? [kind, kind] : hand ? [null, kind] : [kind, null];
    o!.x = f!.x + 1;
    for (let step = 0; step < 400; step++) {
      const mine = { ...emptyInput(), moveX: step % 120 < 60 ? 0 : 0.5, roll: step === 200, jump: step === 320 };
      mine.hand[hand] = step % 40 < 5;
      mine.throw[hand] = step === 260;
      stepWorld(world, [mine]);
      world.fighters.forEach((g, i) => figures[i]!.show(g, spot(g), numbers.STEP));
      for (const g of figures) for (const m of [...g.hands, g.head]) if (!m.elements.every(Number.isFinite)) throw new Error(`${kind} ${hand} at ${step}`);
    }
  }
});

/** The furthest point of the weapon from the middle of the body: how far, and in which direction, degrees to the left */
function furthest(pose: Pose, kind: WeaponKind | null, hand: 0 | 1): { far: number; way: number } {
  const m = handIn(pose, hand).multiply(gripOf(kind, hand)), p = new Vector3();
  let far = 0, way = 0;
  for (const point of HITS[kind ?? 'fist']) {
    p.set(...point).applyMatrix4(m);
    if (Math.hypot(p.x, p.z) > far) { far = Math.hypot(p.x, p.z); way = (Math.atan2(-p.x, -p.z) * 180) / Math.PI; }
  }
  return { far, way };
}
const STRIKES = [...WEAPON_KINDS, null].flatMap((kind) => [0, 1, 2].map((combo) => ({ kind, combo, name: `${kind ?? 'fist'} ${combo}`, ...strikeOf(kind), act: actOf(kind, false, combo, 1) })))
  .filter(({ kind, combo, act }) => !combo || act.clip !== actOf(kind, false, 0, 1).clip);

test('what one sees reaches as far as what counts, and sweeps over the whole angle', () => {
  const pose = newPose(), wrong: string[] = [];
  for (const { kind, name, reach, arc, act: { clip } } of STRIKES) {
    const [blow, over] = clip.marks, half = (arc * 90) / Math.PI;
    let most = 0, left = -180, right = 180;
    for (let i = 0; i <= 40; i++) {
      sample(pose, clip, blow + ((over - blow) * i) / 40);
      const { far, way } = furthest(pose, kind, 1);
      most = Math.max(most, far);
      if (far < reach * 0.6) continue;              // a blade above the head points nowhere
      left = Math.max(left, way);
      right = Math.min(right, way);
    }
    if (most < reach - 0.1 || most > reach + 0.15) wrong.push(`${name}: ${most.toFixed(2)} m of ${reach}`);
    // Thrusts, bashes and fists sweep nothing: they are turned to whoever they meet
    if (arc > 0.8 && !!kind && !WEAPONS[kind].shield && kind !== 'stone' && (left < half - 6 || right > 6 - half)) wrong.push(`${name}: from ${left.toFixed()} to ${right.toFixed()} of ${half.toFixed()} degrees to each side`);
  }
  expect(wrong).toEqual([]);
});

test('no joint of an arm jumps in a strike', () => {
  const a = new Quaternion(), b = new Quaternion();
  for (const { name, act: { clip } } of STRIKES) for (let i = 1; i < clip.poses.length; i++) for (let joint = 6; joint < 14; joint++) {
    const turned = a.fromArray(clip.poses[i]!, turnOf(joint)).angleTo(b.fromArray(clip.poses[i - 1]!, turnOf(joint)));
    if (turned > 1.5) throw new Error(`${name}: ${NAMES[joint]} turns ${((turned * 180) / Math.PI).toFixed()} degrees at ${(i / clip.rate).toFixed(2)}`);
  }
});

test('eight at once take less than 1.5 ms', () => {
  const world = begin(8), figures = world.fighters.map(() => new Figure(new Color()));
  world.fighters.forEach((f) => { f.holds = ['roundShield', 'sword']; });
  const round = (steps: number): number => {
    let spent = 0;
    for (let i = 0; i < steps; i++) {
      stepWorld(world, world.fighters.map((_, k) => ({ ...emptyInput(), moveX: Math.cos(i / 40 + k), moveY: Math.sin(i / 40 + k), hand: [false, (i + k * 7) % 40 < 3] as [boolean, boolean] })));
      const from = performance.now();
      world.fighters.forEach((f, k) => figures[k]!.show(f, spot(f), numbers.STEP));
      spent += performance.now() - from;
    }
    return spent / steps;
  };
  round(300);
  const each = Math.min(round(200), round(200), round(200));
  console.log(`eight figures: ${each.toFixed(3)} ms`);
  expect(each).toBeLessThan(1.5);
});

const JOINTS = [...NAMES, 'skirt', ...FINGER_NAMES];
const openOf = (figure: Figure): [number, number] => (figure as unknown as { palms: Hands }).palms.open;
test('a hand is a fist when it holds or strikes, and open when somebody falls', () => {
  const world = begin(1), f = world.fighters[0]!, figure = new Figure(new Color());
  f.holds = [null, 'sword'];
  const go = (seconds: number): void => { for (let t = 0; t < seconds; t += numbers.STEP) { figure.show(f, spot(f), numbers.STEP); f.time += numbers.STEP; } };
  go(0.5);
  expect(openOf(figure)).toEqual([RELAXED, 0]);
  Object.assign(f, { state: 'down', time: 0, lasts: 9, holds: [null, null] });
  go(0.3);
  expect(openOf(figure)).toEqual([1, 1]);
  // A first blow with the bare fist: it is closed before it lands
  Object.assign(f, { state: 'free', time: 0 });
  go(0.5);
  Object.assign(f, { state: 'strike', phase: 'windup', time: 0, hand: 1 });
  go(strikeOf(null).windup);
  expect(openOf(figure)[1]).toBe(0);
});
test('fingers bend without a jump, and in a fist they are where the model has them', () => {
  for (const side of [0, 1] as const) {
    fingersAt(side, 0).forEach((m, i) => {
      const there = FINGER_RESTS[side * PER_HAND + i]!.clone().sub(RESTS[side ? 13 : 9]!);
      expect(new Vector3().setFromMatrixPosition(m).distanceTo(there), FINGER_NAMES[side * PER_HAND + i]).toBeLessThan(0.001);
    });
    for (let open = 0; open < 1; open += 1 / 32) fingersAt(side, open).forEach((m, i) => {
      const next = fingersAt(side, open + 1 / 32)[i]!, a = new Quaternion().setFromRotationMatrix(m), b = new Quaternion().setFromRotationMatrix(next);
      expect(a.angleTo(b), `${FINGER_NAMES[side * PER_HAND + i]} at ${open}`).toBeLessThan(0.35);
    });
  }
});

const jointsOf = (figure: Figure): Vector3[] => (figure as unknown as { bones: { bones: { matrixWorld: Matrix4 }[] } }).bones.bones.map((b) => new Vector3().setFromMatrixPosition(b.matrixWorld));

test('whoever is pushed over falls that way, lies on the sand and not in it, and whoever sits on them looks at their head', () => {
  for (const state of ['down', 'dead'] as const) for (let way = 0; way < 8; way++) {
    const world = begin(2), [f, o] = world.fighters, figure = new Figure(new Color()), above = new Figure(new Color()), a = (way * Math.PI) / 4 + 0.1, words = `${state} ${way}`;
    figure.show(f!, spot(f!), numbers.STEP);
    above.show(o!, spot(o!), numbers.STEP);
    Object.assign(f!, { state, lasts: 9, time: 0, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3 });
    for (; f!.time < 1.5; f!.time += numbers.STEP) {
      figure.show(f!, spot(f!), numbers.STEP);
      jointsOf(figure).forEach((p, i) => expect(p.y, `${words} at ${f!.time}: ${JOINTS[i]}`).toBeGreaterThan(-0.01));
    }
    const joints = jointsOf(figure), body = joints[5]!.clone().sub(joints[0]!);
    expect(Math.max(joints[0]!.y, joints[3]!.y, joints[5]!.y), words).toBeLessThan(0.35);
    const along = (body.x * Math.cos(a) + body.z * Math.sin(a)) / Math.hypot(body.x, body.z);
    expect(along, words).toBeGreaterThan(0.6);
    if (state === 'dead') continue;
    Object.assign(f!, { state: 'pinned', time: 0, other: 1 });
    Object.assign(o!, { state: 'pin', x: f!.x, y: f!.y, lasts: numbers.PIN.every, other: 0 });
    for (; f!.time < 0.5; f!.time += numbers.STEP, o!.time += numbers.STEP) {
      figure.show(f!, spot(f!), numbers.STEP, 1, { other: above });
      above.show(o!, spot(o!), numbers.STEP, 1, { other: figure });
    }
    const chest = jointsOf(above)[3]!.sub(jointsOf(above)[0]!), head = jointsOf(figure)[5]!.sub(jointsOf(figure)[0]!);
    expect(chest.x * head.x + chest.z * head.z, words).toBeGreaterThan(0);
  }
});

test('no foot and no hand goes into the sand in a roll, whatever is held', () => {
  for (const kind of [...WEAPON_KINDS, null]) for (const angle of [0, 2, 4]) {
    const world = begin(1), f = world.fighters[0]!, figure = new Figure(new Color());
    f.holds = kind && WEAPONS[kind].hands === 2 ? [kind, kind] : [null, kind];
    for (let step = 0; step < 90; step++) {
      stepWorld(world, [{ ...emptyInput(), moveX: Math.cos(angle), moveY: Math.sin(angle), lookX: 1, roll: step === 20 }]);
      figure.show(f, spot(f), numbers.STEP);
      jointsOf(figure).forEach((p, i) => expect(p.y, `${kind} ${angle} at ${step}: ${JOINTS[i]}`).toBeGreaterThan(-0.01));
    }
  }
});
