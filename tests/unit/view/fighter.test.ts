/** The gladiators: the skeleton is that of the model, feet stay where they stand, and eight of them cost little */
import { readFileSync } from 'node:fs';
import { Color, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { createWorld, emptyInput, numbers, stepWorld, strikeOf, WEAPON_KINDS, WEAPONS, type Arena, type WeaponKind, type World } from '../../../src/sim';
import { NAMES, RESTS } from '../../../src/view/fighter/bones';
import { Figure } from '../../../src/view/fighter/figure';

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
  NAMES.forEach((name, i) => expect(places.get(name)!.distanceTo(RESTS[i]!), name).toBeLessThan(0.002));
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

test('the point is where the rules say that it hits', () => {
  const TIPS: Partial<Record<WeaponKind, number>> = { sword: 0.69, spear: 0.98, axe: 0.52, greatsword: 1.12, halberd: 1.6, longSpear: 1.7 };
  const lines: string[] = [], checks: (() => void)[] = [];
  for (const [kind, tip] of Object.entries(TIPS) as [WeaponKind, number][]) for (let combo = 0; combo < 3; combo++) {
    const world = begin(1), f = world.fighters[0]!, figure = new Figure(new Color()), { windup, active, recover, reach, arc } = strikeOf(kind), two = WEAPONS[kind].hands === 2;
    f.holds = two ? [kind, kind] : [null, kind];
    f.angle = 0;
    for (let i = 0; i < 20; i++) figure.show(f, spot(f), numbers.STEP);
    Object.assign(f, { state: 'strike', hand: 1, combo });
    let far = 0, from = 9, to = -9;
    for (f.time = 0; f.time < windup + active + recover; f.time += numbers.STEP / 2) {
      figure.show(f, spot(f), numbers.STEP / 2);
      if (f.time < windup || f.time > windup + active) continue;
      const p = new Vector3(0, tip, 0).applyMatrix4(figure.hands[1]), x = p.x - f.x, z = p.z - f.y, way = Math.atan2(z, x);
      far = Math.max(far, Math.hypot(x, z));
      if (Math.hypot(x, z) < reach * 0.7) continue;   // a blade above the head points nowhere
      from = Math.min(from, way);
      to = Math.max(to, way);
    }
    lines.push(`${kind} ${combo}: ${far.toFixed(2)} m of ${reach}, ${Math.round(((to - from) * 180) / Math.PI)} degrees of ${Math.round((arc * 180) / Math.PI)}`);
    checks.push(() => {
      expect(Math.abs(far - reach), `${kind} ${combo}`).toBeLessThan(0.65);
      expect((to + from) / 2, `${kind} ${combo} looks forward`).toBeGreaterThan(-1);
      expect((to + from) / 2, `${kind} ${combo} looks forward`).toBeLessThan(1);
    });
  }
  console.log(lines.join('\n'));
  for (const check of checks) check();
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
