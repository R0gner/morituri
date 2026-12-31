/** The arena in the shape of a window: nothing stands outside or in something else, nobody has it better, and 16:9 is what it always was. */
import { describe, expect, test } from 'vitest';
import { ARENAS, arenaOf, createMatch, createWorld, numbers, shapeOf, startRound, wrapDeltaIn, type Arena, type Point } from '../../../src/sim';
import { isFree, walkFrom, wayTo } from './ways';

const { SHAPE, LIFT, RADIUS } = numbers;
const SHAPES = [['4:3', 4 / 3], ['3:2', 3 / 2], ['16:10', 16 / 10], ['16:9', 16 / 9], ['20:9', 20 / 9], ['21:9', 21 / 9], ['the widest', SHAPE.most]] as const;
const all = (shape: number): [Arena, number][] => ARENAS.flatMap(({ id }) => [4, 8].map((people): [Arena, number] => [arenaOf(id, people, shape), people]));

test('a window has its own shape, or the nearest there is', () => {
  expect(shapeOf(1920, 1080)).toBe(SHAPE.usual);
  // 16:9 but for a pixel, and nobody knows
  expect([shapeOf(1366, 768), shapeOf(0, 0), shapeOf(100, 0), shapeOf(NaN, 5)]).toEqual([SHAPE.usual, SHAPE.usual, SHAPE.most, SHAPE.usual]);
  expect(shapeOf(915, 412)).toBe(915 / 412);
  expect(shapeOf(3440, 1440)).toBe(3440 / 1440);
  expect([shapeOf(3840, 1080), shapeOf(1024, 768), shapeOf(500, 900)]).toEqual([SHAPE.most, SHAPE.least, SHAPE.least]);
});

test('16:9 is what it always was, to the last digit', () => {
  // The sum of all of them as they were before there were other shapes
  const text = JSON.stringify(ARENAS.map(({ id }) => [arenaOf(id, 4), arenaOf(id, 8)]));
  let sum = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193);
  expect([sum >>> 0, text.length]).toEqual([2764525425, 8150]);
  for (const { id, small, large } of ARENAS) expect([arenaOf(id, 4, SHAPE.usual), arenaOf(id, 5, SHAPE.usual)]).toEqual([small, large]);
});

test('the same shape is the same object, and another one does not exist', () => {
  expect(arenaOf('pit', 3, 1.5)).toBe(arenaOf('pit', 4, 1.5));
  for (const shape of [1.3, 2.41, 0, -2, NaN, Infinity]) expect(() => arenaOf('pit', 3, shape)).toThrow();
});

test('a round keeps its arena, the next one has the shape that is wanted by then', () => {
  const match = createMatch({ people: ['a', 'b'], goal: { kind: 'first', rounds: 3 }, arenas: ['gates'], seed: 1 });
  expect(startRound(match).arena).toBe(arenaOf('gates', 2));
  match.shape = SHAPE.least;
  expect(startRound(match).arena).toBe(arenaOf('gates', 2, SHAPE.least));
});

describe.each(SHAPES)('%s', (_, shape) => {
  test('as large as at 16:9, and exactly in this shape', () => {
    for (const [arena, people] of all(shape)) {
      const usual = arenaOf(arena.id, people);
      expect(arena.width / arena.height).toBeCloseTo(shape, 9);
      expect(arena.width * arena.height).toBeCloseTo(usual.width * usual.height, 6);
      expect([arena.walls.length, arena.columns.length, arena.places.length, arena.boxes.length]).toEqual([usual.walls.length, usual.columns.length, usual.places.length, usual.boxes.length]);
    }
  });

  test('no start place, hatch or block lies outside or in another one', () => {
    for (const [arena, people] of all(shape)) {
      const { width, height, walls, columns, places, boxes } = arena, name = `${arena.id} ${people}`, inside = (x: number, y: number, dx: number, dy: number): boolean => x - dx > -1e-9 && y - dy > -1e-9 && x + dx < width + 1e-9 && y + dy < height + 1e-9;
      for (const w of walls) expect(inside(w.x + w.width / 2, w.y + w.height / 2, w.width / 2, w.height / 2), name).toBe(true);
      for (const c of columns) expect(inside(c.x, c.y, c.radius, c.radius), name).toBe(true);
      for (const p of places) { expect(inside(p.x, p.y, RADIUS, RADIUS), name).toBe(true); expect(isFree(arena, p.x, p.y, RADIUS), `${name} place`).toBe(true); }
      // The frame of a hatch is a little larger than its hole
      const hx = LIFT.x + 0.04, hy = LIFT.y + 0.04, off = (a: Point, x: number, y: number): [number, number] => { const [dx, dy] = wrapDeltaIn(arena, a.x - x, a.y - y); return [Math.abs(dx), Math.abs(dy)]; };
      for (const b of boxes) {
        expect(inside(b.x, b.y, hx, hy), name).toBe(true);
        for (const w of walls) { const [dx, dy] = off(b, w.x + w.width / 2, w.y + w.height / 2); expect(dx > hx + w.width / 2 || dy > hy + w.height / 2, `${name} hatch in a wall`).toBe(true); }
        for (const c of columns) { const [dx, dy] = off(b, c.x, c.y); expect(Math.hypot(Math.max(0, dx - hx), Math.max(0, dy - hy)), `${name} hatch in a column`).toBeGreaterThan(c.radius); }
        for (const o of boxes) if (o !== b) { const [dx, dy] = off(b, o.x, o.y); expect(dx > hx * 2 || dy > hy * 2, `${name} two hatches`).toBe(true); }
        for (const p of places) { const [dx, dy] = off(b, p.x, p.y); expect(Math.hypot(Math.max(0, dx - hx), Math.max(0, dy - hy)), `${name} place on a hatch`).toBeGreaterThan(RADIUS); }
      }
      for (const [i, c] of columns.entries()) {
        for (const w of walls) { const [dx, dy] = off(c, w.x + w.width / 2, w.y + w.height / 2); expect(Math.hypot(Math.max(0, dx - w.width / 2), Math.max(0, dy - w.height / 2)), `${name} column in a wall`).toBeGreaterThan(c.radius); }
        for (const o of columns.slice(i + 1)) expect(Math.hypot(...off(c, o.x, o.y)), `${name} two columns`).toBeGreaterThan(c.radius * 2);
      }
    }
  });

  test('the way to the first weapon, to the next one and to the next gladiator is the same for all, and everything can be reached', () => {
    for (const [arena, people] of all(shape)) {
      const { places, boxes: [, ...around] } = arena, walks = places.map((p) => walkFrom(arena, p));
      expect((walks[0] as unknown as { missed: number }).missed, arena.id).toBe(0);
      // Metres by which it may be longer for somebody. Those of the weapons are the ones of The Cross at 16:9, in all other shapes it is nothing.
      for (const [list, most] of [[around.filter((_, i) => i % 2 === 0), 0.06], [around.filter((_, i) => i % 2 === 1), 0.14], [places, 0.5]] as const) {
        const far = places.map((p, i) => Math.min(...list.filter((q) => q !== p).map(wayTo(arena, p, walks[i]!))));
        expect(Math.max(...far) - Math.min(...far), `${arena.id} ${people}: ${far.map((f) => f.toFixed(2)).join(' ')}`).toBeLessThan(list !== places && arena.shape ? 0.001 : most);
        expect(Math.min(...far)).toBeGreaterThan(1.7);
      }
    }
  });
});

test('whoever rises looks at the middle', () => {
  const { fighters, arena } = createWorld({ arena: arenaOf('sands', 8, SHAPE.least), people: ['a', 'b', 'c'], seed: 4 });
  for (const { x, y, angle } of fighters) expect(Math.atan2(arena.height / 2 - y, arena.width / 2 - x)).toBeCloseTo(angle, 6);
});
