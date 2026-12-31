import type { Matrix4 } from 'three/webgpu';
import { Scene } from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { ARENAS, arenaOf, botInput, createBrain, createWorld, emptyInput, numbers, remember, stepWorld, WEAPON_KINDS, wrapDeltaIn, type GameEvent, type World } from '../../../src/sim';
import { DEEP, Hatches, lowering, narrowAt, stageAt, TIMES } from '../../../src/view/hatches';
import type { Slot } from '../../../src/view/models';
import type { Pen } from '../../../src/view/pen';
import { SHAPES } from '../../../src/view/things/kinds';
import { lifted } from '../../../src/view/things/pose';

const { LIFT } = numbers;
/** What a hatch gives to the pen: what, and where */
function drawnBy(hatches: Hatches): { name: string; x: number; y: number; z: number; scale: number }[] {
  const drew: { name: string; x: number; y: number; z: number; scale: number }[] = [];
  hatches.draw({
    copies: [[0, 0]], at() {},
    draw(slot: Slot, { elements: e }: Matrix4) { drew.push({ name: slot.name, x: e[12]!, y: e[13]!, z: e[14]!, scale: Math.hypot(e[0]!, e[1]!, e[2]!) }); },
  } as unknown as Pen);
  return drew;
}
const isPart = (name: string): boolean => name.startsWith('hatch');

describe('a lift', () => {
  test('is shut long before, and level with the floor from the moment the weapon can be taken', () => {
    for (const t of [-9, TIMES.trembles - 0.01]) expect(stageAt(t)).toMatchObject({ deep: DEEP, open: 0, shakes: 0 });
    expect(stageAt(TIMES.trembles + 0.5)).toMatchObject({ deep: DEEP, open: 0 });
    expect(stageAt(TIMES.trembles + 0.5).shakes).toBeGreaterThan(0);
    expect(stageAt(TIMES.opens + LIFT.opens)).toMatchObject({ open: 1, shakes: 0 });
    for (let t = 0; t < 2; t += 0.01) expect(stageAt(t).deep).toBeLessThan(0.03);
    expect(lowering(0)).toMatchObject({ deep: 0, open: 1 });
    expect(lowering(TIMES.shut)).toMatchObject({ deep: DEEP, open: 0 });
  });
  test('never jumps, comes up all the time, quick at first and slower at the end', () => {
    for (const waits of [false, true]) for (let t = -3; t < 1.2; t += 0.001) for (const k of ['deep', 'open', 'settled'] as const) {
      if (waits && t < TIMES.opens + 0.001) continue;                      // it has been up since the last time
      expect(Math.abs(stageAt(t + 0.001, waits)[k] - stageAt(t, waits)[k]), `${k} ${t}`).toBeLessThan(0.02);
    }
    for (let t: number = TIMES.rises; t < -0.01; t += 0.01) expect(stageAt(t + 0.01).deep).toBeLessThan(stageAt(t).deep);
    expect(stageAt(TIMES.rises / 2).deep).toBeLessThan(DEEP * 0.4);
  });
  test('the leaves are out of the way of the platform when it goes down and when it comes up', () => {
    for (let t = 0; t < TIMES.shut; t += 0.01) if (lowering(t).open < 0.97) expect(lowering(t).deep).toBeGreaterThan(0.75);
    for (let t: number = TIMES.opens; t < 0; t += 0.01) if (stageAt(t).open < 0.9) expect(stageAt(t).deep).toBeGreaterThan(0.75);
  });
});

test('every weapon fits into the shaft on its way up, and lies in the middle in the end', () => {
  const pose = { x: 0, y: 0, z: 0, angle: 0, pitch: 0, roll: 0, pivot: 0 };
  for (const kind of WEAPON_KINDS) if (kind !== 'stone') for (let t: number = TIMES.opens; t <= 0.3; t += 0.01) {
    const { deep, settled } = stageAt(t), k = narrowAt(deep), { x, pitch } = lifted(kind, { x: 0.3, high: 0.17 }, LIFT.x - 0.08, deep / k, settled, pose), { tip, pommel } = SHAPES[kind];
    for (let along = 0; along <= tip - pommel; along += 0.05) {
      const out = Math.abs(x + Math.cos(pitch) * along) * k, down = deep + Math.sin(pitch) * along * k;
      if (down > 0.05) expect(out, `${kind} ${t.toFixed(2)} s, ${down.toFixed(2)} m deep`).toBeLessThan(LIFT.x * narrowAt(down) + 0.02);
    }
    if (t > 0.25) expect(x).toBeCloseTo((pommel - tip) / 2, 2);
  }
});

test('all weapons of a round come up out of the shaft, are never suddenly there, and lie on the platform until somebody takes them', () => {
  for (const { small, large } of ARENAS) for (const arena of [small, large]) {
    const world: World = createWorld({ arena, people: ['a', 'b'], seed: 4 }), hatches = new Hatches(new Scene()), idle = world.fighters.map(emptyInput), last = new Map<string, { y: number; scale: number }>();
    let opened = 0, dust = 0, rose = 0;
    hatches.begin(world);
    for (let i = 0; i < 60 * 11; i++) {
      const before = remember(world);
      world.events = [];
      stepWorld(world, idle);
      const events: GameEvent[] = [...world.events];
      hatches.next({ world, before, blend: 1, slow: 1, seconds: 1 / 60, events }, () => dust++);
      const drew = drawnBy(hatches).filter((d) => !isPart(d.name)), seen = new Map(drew.map((d) => [`${d.x} ${d.z}`, d]));
      rose += drew.length;
      for (const e of events) {
        if (e.type !== 'box') continue;
        opened++;
        const t = world.things.find((o) => o.mode === 'ground' && o.x === e.x && o.y === e.y)!, on = hatches.on(t)!.elements;
        // The one that was drawn on the way up goes on where it was
        expect([...last.values()].some((was) => Math.abs(was.y - on[13]!) < 0.05 && Math.abs(was.scale - Math.hypot(on[0]!, on[1]!, on[2]!)) < 0.05)).toBe(true);
      }
      last.clear();
      for (const [key, d] of seen) last.set(key, d);
    }
    expect(opened).toBeGreaterThan(1);
    expect(dust).toBeGreaterThan(10);
    expect(rose).toBeGreaterThan(opened * 50);
    for (const t of world.things) if (arena.boxes.some((b) => b.x === t.x && b.y === t.y)) expect(hatches.on(t)).not.toBeNull();
  }
});

test('once the weapon is gone and nobody is near, the empty platform goes down and the leaves close', () => {
  const arena = arenaOf('sands', 2), world = createWorld({ arena, people: ['a', 'b'], seed: 1 }), hatches = new Hatches(new Scene()), [h] = arena.boxes, someone = world.fighters[0]!;
  world.phase = 'fight';
  world.nextBox = Infinity;
  world.boxes = [{ x: h!.x, y: h!.y, inside: 'axe', opensIn: 0.5 }];
  hatches.begin(world);
  const go = (seconds: number): number => {
    for (let i = 0; i < seconds * 60; i++) { const before = remember(world); stepWorld(world, []); hatches.next({ world, before, blend: 1, slow: 1, seconds: 1 / 60, events: [...world.events] }, () => {}); }
    return drawnBy(hatches).filter((d) => d.name === 'hatchPlate').length;
  };
  expect(go(5)).toBe(1);
  Object.assign(someone, { x: h!.x, y: h!.y + 0.3 });
  world.things = [];
  expect(go(3)).toBe(1);
  someone.x += 4;
  expect(go(0.4)).toBe(1);
  expect(go(0.5)).toBe(0);
});

test('online the weapon lies there a little before the server says so, and the lift stays up meanwhile', () => {
  const arena = arenaOf('sands', 2), world = createWorld({ arena, people: ['a', 'b'], seed: 1 }), hatches = new Hatches(new Scene()), [h] = arena.boxes;
  world.phase = 'fight';
  world.nextBox = Infinity;
  world.boxes = [{ x: h!.x, y: h!.y, inside: 'axe', opensIn: 0.2 }];
  hatches.begin(world);
  let said: GameEvent[] = [];
  for (let i = 0; i < 60; i++) {
    const before = remember(world);
    stepWorld(world, []);
    if (world.events.some((e) => e.type === 'box')) said = [...world.events];
    hatches.next({ world, before, blend: 1, slow: 1, seconds: 1 / 60, events: i === 30 ? said : [] }, () => {});
    expect(drawnBy(hatches).filter((d) => d.name === 'hatchPlate')).toHaveLength(1);
    if (world.things.length) expect(hatches.on(world.things[0]!)).not.toBeNull();
  }
  expect(said).toHaveLength(1);
});

test('across full rounds: no trembling without a box, no two things in one box, no weapon or door hanging in the air', () => {
  for (const [arenaId, people, seed] of [['sands', 8, 1], ['passage', 4, 2], ['pit', 4, 3], ['columns', 8, 4], ['gates', 4, 5], ['cross', 8, 6]] as const) {
    const arena = arenaOf(arenaId, people);
    const world = createWorld({ arena, people: Array.from({ length: people }, (_, i) => `b${i}`), seed });
    const brains = world.fighters.map((f) => createBrain('middle', seed * 10 + f.id));
    const hatches = new Hatches(new Scene());
    hatches.begin(world);

    // Track per hatch: when it began trembling, whether it opened, and whether it trembled more than once before opening
    const started = new Map<number, number>();
    let totalBoxes = 0;
    for (let step = 0; step < 60 * 50 && world.phase !== 'over'; step++) {
      const before = remember(world);
      stepWorld(world, world.fighters.map((f) => botInput(world, f.id, brains[f.id]!, false)));
      const events: GameEvent[] = [...world.events], frame = { world, before, blend: 1, slow: 1, seconds: numbers.STEP, events };
      hatches.next(frame, () => {});
      const drew = drawnBy(hatches);

      const boxEvents = events.filter((e) => e.type === 'box');
      for (const e of boxEvents) {
        totalBoxes++;
        const i = arena.boxes.findIndex((b) => b.x === e.x && b.y === e.y);
        // Must have trembled before opening
        expect(started.has(i), `${arenaId} box ${i} opened without trembling`).toBe(true);
        started.delete(i);
        // Never two ground things inside one box when it opens
        const inside = world.things.filter((t) => t.mode === 'ground' && Math.abs(t.x - e.x) < 0.72 && Math.abs(t.y - e.y) < 0.42);
        expect(inside.length, `${arenaId} two things in box ${i} at step ${step}`).toBeLessThanOrEqual(1);
      }

      const state = (hatches as unknown as { all: { x: number; y: number; stage: { shakes: number } }[] }).all;
      state.forEach((h, i) => {
        if (h.stage.shakes > 0) {
          const from = started.get(i);
          if (from === undefined) started.set(i, step);
          // A hatch that started trembling must open after a second (never tremble endlessly or twice)
          expect(step - (from ?? step), `${arenaId} hatch ${i} trembled without opening`).toBeLessThan(75);
        }
      });
      // Nothing in the air: all of it is in the shaft or on the floor, a weapon with its middle on the slant to the rest
      for (const d of drew) if (d.name !== 'hatchGrain') expect(d.y, `${arenaId} ${d.name} in the air at step ${step}`).toBeLessThan(isPart(d.name) ? 0.05 : 0.35);
      // Nobody stands in a hole, whoever is thrown or pushed as well
      for (const b of world.boxes) if (b.opensIn < LIFT.up && b.opensIn > 0) for (const f of world.fighters) {
        if (f.state === 'jump' || f.time < 0.2) continue;
        const [dx, dy] = wrapDeltaIn(arena, f.x - b.x, f.y - b.y);
        expect(Math.abs(dx) > LIFT.x || Math.abs(dy) > LIFT.y, `${arenaId} ${f.id} ${f.state} in the hole at step ${step}`).toBe(true);
      }
    }
    // When the round ends, no hatch stays stuck trembling
    if (world.phase === 'over') {
      const before = remember(world);
      hatches.next({ world, before, blend: 1, slow: 0.12, seconds: numbers.STEP, events: [] }, () => {});
      const state = (hatches as unknown as { all: { stage: { shakes: number } }[] }).all;
      for (const h of state) expect(h.stage.shakes, `${arenaId} trembling after round over`).toBe(0);
    }
    expect(totalBoxes, arenaId).toBeGreaterThan(0);
  }
}, 30_000);

test('an old weapon on a hatch is not mistaken for the new one when a hatch opens', () => {
  const arena = arenaOf('sands', 2), world = createWorld({ arena, people: ['a', 'b'], seed: 1 });
  world.phase = 'fight';
  const h = arena.boxes[0]!;
  // A weapon already lies slightly off-center on the hatch, plus a newly spawned weapon right at the center
  world.things = [
    { id: 10, kind: 'sword', mode: 'ground', x: h.x + 0.1, y: h.y, vx: 0, vy: 0, height: 0, angle: 0, spin: 0, owner: -1, crossed: 0, falls: 0, into: -1, passed: [] },
    { id: 11, kind: 'axe', mode: 'ground', x: h.x, y: h.y, vx: 0, vy: 0, height: 0, angle: 0, spin: 0, owner: -1, crossed: 0, falls: 0, into: -1, passed: [] },
  ];
  const hatches = new Hatches(new Scene());
  hatches.begin(world);
  world.step = 100;
  const frame = { world, before: remember(world), blend: 1, slow: 1, seconds: numbers.STEP, events: [{ type: 'box' as const, kind: 'axe' as const, x: h.x, y: h.y }] };
  hatches.next(frame, () => {});
  expect(hatches.on(world.things[0]!)).toBeNull();
  expect(hatches.on(world.things[1]!)).not.toBeNull();
});
