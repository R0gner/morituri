import { expect, test } from 'vitest';
import { kindOf, Look, readController, stick } from '../../../src/input/controller';

const pad = (axes: number[], ...pressed: number[]) => ({ connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: Number(pressed.includes(i)) })) });

test('a stick that rests a little beside the middle does nothing, and no one is faster than 1', () => {
  expect(stick(0.15, -0.1)).toEqual([0, 0]);
  expect(Math.hypot(...stick(1, 1))).toBeCloseTo(1);
});

test('sticks, cross, triggers, shoulders and buttons', () => {
  expect(readController(pad([1, 0, 0, -1], 6, 5, 0))).toEqual({ moveX: 1, moveY: 0, lookX: 0, lookY: -1, strike: false, block: true, throw: true, take: false, roll: true, jump: false });
  const does = (button: number): string[] => Object.entries(readController(pad([0, 0, 0, 0], button))).filter(([, on]) => on === true).map(([what]) => what);
  expect([7, 6, 11, 5, 2, 0, 1, 4, 3].map(does)).toEqual([['strike'], ['block'], ['block'], ['throw'], ['take'], ['roll'], ['jump'], [], []]);
  const cross = readController(pad([0, 0, 0, 0], 13, 15));
  expect([cross.moveX, cross.moveY]).toEqual([expect.closeTo(Math.SQRT1_2), expect.closeTo(Math.SQRT1_2)]);
});

test('where the buttons are, by the name of the controller', () => {
  expect(['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', '057e-2009-Pro Controller', 'Xbox 360 Controller', undefined].map((id) => kindOf(id))).toEqual(['nintendo', 'nintendo', 'xbox', 'pad']);
});

test('pressing the right stick makes it jump, and nobody turns by that', () => {
  const look = new Look(), at = (x: number, y: number, pressed: boolean, pictures = 1): number => { for (let i = 0; i < pictures; i++) look.next(pad([0, 0, x, y], ...(pressed ? [11] : [])), 1 / 60); const { lookX, lookY } = look.get(); return Math.round(Math.atan2(lookY, lookX) * 180 / Math.PI); };
  expect(at(1, 0, false, 20)).toBe(0);
  // It already slips in the picture before the press is known, jumps to the side, and falls into the middle
  at(0.6, 0.5, false);
  expect(at(0.1, 0.9, true)).toBe(0);
  expect(at(-0.4, 0.4, true, 3)).toBe(0);
  expect(at(0, 0, true, 60)).toBe(0);
  // Whoever wants to turn does so, without a jump
  const first = at(0, 1, true);
  expect(first).toBeGreaterThan(5);
  expect(first).toBeLessThan(45);
  expect(at(0, 1, true, 30)).toBe(90);
  expect(at(0, -1, true, 30)).toBe(-90);
  // Letting go makes it jump as well
  expect(at(0.7, 0.2, false, 2)).toBe(-90);
  at(0, 0, false, 10);
  expect(look.get()).toEqual({ lookX: 0, lookY: 0 });
});
