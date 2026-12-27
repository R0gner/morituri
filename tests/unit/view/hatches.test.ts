import { Scene } from 'three/webgpu';
import { describe, expect, test } from 'vitest';
import { ARENAS, createWorld, emptyInput, remember, stepWorld, type GameEvent, type World } from '../../../src/sim';
import { Hatches, stageAt, TIMES } from '../../../src/view/hatches';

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
