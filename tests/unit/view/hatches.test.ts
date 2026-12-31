import { Matrix4, Scene } from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { ARENAS, arenaOf, botInput, createBrain, createWorld, emptyInput, numbers, remember, stepWorld, type GameEvent, type World } from '../../../src/sim';
import { Hatches, stageAt, TIMES } from '../../../src/view/hatches';
import type { Slot } from '../../../src/view/models';
import type { Pen } from '../../../src/view/pen';

describe('a hatch', () => {
  test('is shut long before and long after, and open when the weapon comes out', () => {
    for (const t of [-9, TIMES.trembles - 0.01, TIMES.down + 0.01]) expect(stageAt(t)).toMatchObject({ up: 0, apart: 0, shakes: 0 });
    expect(stageAt(-0.7)).toMatchObject({ up: 0, apart: 0 });
    expect(stageAt(-0.7).shakes).toBeGreaterThan(0);
    expect(stageAt(0).up).toBeGreaterThan(0.4);
    expect(stageAt(0.25)).toMatchObject({ apart: 1, out: 1 });
  });
  test('never jumps', () => {
    for (let t = -1.2; t < 1.2; t += 0.001) for (const k of ['up', 'apart', 'out'] as const) expect(Math.abs(stageAt(t + 0.001)[k] - stageAt(t)[k])).toBeLessThan(0.02);
  });
});

test('all boxes of a round come up through a hatch, which lifts whoever stands there and has the weapon until it is down', () => {
  for (const { small, large } of ARENAS) for (const arena of [small, large]) {
    const world: World = createWorld({ arena, people: ['a', 'b'], seed: 4 }), hatches = new Hatches(new Scene()), idle = world.fighters.map(emptyInput);
    let opened = 0, dust = 0, lifted = 0, kept = 0;
    hatches.begin(world);
    for (let i = 0; i < 60 * 11; i++) {
      const before = remember(world);
      world.events = [];
      stepWorld(world, idle);
      const events: GameEvent[] = [...world.events], frame = { world, before, blend: 1, slow: 1, seconds: 1 / 60, events };
      hatches.next(frame, () => dust++);
      const boxes = events.filter((e) => e.type === 'box');
      for (const { x, y } of boxes) {
        opened++;
        expect(hatches.heightAt(x, y)).toBeGreaterThan(0.4);
        expect(hatches.heightAt(x + 1.5, y)).toBe(0);
      }
      const others = hatches.others(frame).world.things.length;
      if (boxes.length) expect(others).toBe(world.things.length - boxes.length);
      if (others < world.things.length) kept++;
      if (arena.boxes.some((b) => hatches.heightAt(b.x, b.y) > 0)) lifted++;
    }
    expect(opened).toBeGreaterThan(1);
    expect(dust).toBeGreaterThan(10);
    expect(lifted).toBeGreaterThan(30);
    expect(lifted).toBeLessThan(60 * 5);
    expect(kept).toBeGreaterThan(20);
  }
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
    const drew: { name: string; y: number; scale: number }[] = [];
    const pen = {
      copies: [[0, 0]],
      at() {},
      draw(slot: Slot, m: Matrix4) {
        const e = m.elements;
        const scale = Math.hypot(e[0]!, e[1]!, e[2]!);
        drew.push({ name: slot.name, y: e[13]!, scale });
      },
    } as unknown as Pen;

    for (let step = 0; step < 60 * 50 && world.phase !== 'over'; step++) {
      const before = remember(world);
      stepWorld(world, world.fighters.map((f) => botInput(world, f.id, brains[f.id]!, false)));
      const events: GameEvent[] = [...world.events], frame = { world, before, blend: 1, slow: 1, seconds: numbers.STEP, events };
      hatches.next(frame, () => {});
      drew.length = 0;
      hatches.draw(frame, pen);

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

      const state = (hatches as unknown as { all: { x: number; y: number; stage: { shakes: number; up: number } }[] }).all;
      state.forEach((h, i) => {
        if (h.stage.shakes > 0) {
          const from = started.get(i);
          if (from === undefined) started.set(i, step);
          // A hatch that started trembling must open within ~1.2 s (never tremble endlessly or twice)
          expect(step - (from ?? step), `${arenaId} hatch ${i} trembled without opening`).toBeLessThan(75);
        }
        // Doors never float in mid-air: every drawn door stays at ground level
      });
      for (const d of drew) {
        if (d.name === 'hatchDoor') expect(d.y, `${arenaId} floating door at step ${step}`).toBeLessThan(0.06);
        if (d.name !== 'hatchRim' && d.name !== 'hatchDoor' && d.name !== 'hatchDeck' && d.name !== 'arena/crate') {
          // A weapon drawn by hatches must sit on top of a raised box (never hanging in the air over a shut hatch)
          const highest = Math.max(...state.map((h) => h.stage.up));
          expect(highest, `${arenaId} weapon drawn by hatches while no box is up`).toBeGreaterThan(0);
          expect(d.y, `${arenaId} weapon height out of range at step ${step}`).toBeGreaterThan(0);
          expect(d.y, `${arenaId} weapon too high above crate at step ${step}`).toBeLessThan(highest + 0.25);
        }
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
});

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
  const scales = new Map<string, number>();
  const pen = {
    copies: [[0, 0]],
    at() {},
    draw(slot: Slot, m: Matrix4) { scales.set(slot.name, Math.hypot(m.elements[0]!, m.elements[1]!, m.elements[2]!)); },
  } as unknown as Pen;
  hatches.draw(frame, pen);
  // The old sword stays full size (1.0); only the newly spawned axe starts emerging (0.7)
  expect(scales.get('sword')).toBeCloseTo(1, 3);
  expect(scales.get('axe')).toBeCloseTo(0.7, 3);
});
