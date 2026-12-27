import { expect, test } from 'vitest';
import { kindOf, readController, stick } from '../../../src/input/controller';

const pad = (axes: number[], ...pressed: number[]) => ({ connected: true, mapping: 'standard', axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: Number(pressed.includes(i)) })) });

test('a stick that rests a little beside the middle does nothing, and no one is faster than 1', () => {
  expect(stick(0.15, -0.1)).toEqual([0, 0]);
  expect(Math.hypot(...stick(1, 1))).toBeCloseTo(1);
});

test('sticks, cross, triggers, shoulders and buttons', () => {
  expect(readController(pad([1, 0, 0, -1], 6, 5, 0))).toEqual({ moveX: 1, moveY: 0, lookX: 0, lookY: -1, hand: [true, false], throw: [false, true], roll: true, jump: false });
  const cross = readController(pad([0, 0, 0, 0], 13, 15));
  expect([cross.moveX, cross.moveY]).toEqual([expect.closeTo(Math.SQRT1_2), expect.closeTo(Math.SQRT1_2)]);
});

test('where the buttons are, by the name of the controller', () => {
  expect(['Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', '057e-2009-Pro Controller', 'Xbox 360 Controller', undefined].map((id) => kindOf(id))).toEqual(['nintendo', 'nintendo', 'pad', 'pad']);
});
