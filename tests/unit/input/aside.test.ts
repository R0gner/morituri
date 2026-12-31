import { expect, test } from 'vitest';
import { Aside, HELD, type Spare } from '../../../src/input/aside';
import { readController } from '../../../src/input/controller';

const STICK = 11, LEFT = 2, UP = 12;
const pad = (axes: number[], ...pressed: number[]) => ({ connected: true, mapping: 'standard', axes: [0, 0, ...axes], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: Number(pressed.includes(i)) })) });
/** So many pictures with the same, as a page that waits for an answer from the first press on */
function hands() {
  const aside = new Aside(), waits = { answer: false, drop: false };
  return { aside, waits, for(seconds: number, axes: number[], ...pressed: number[]): Spare[] {
    const out: Spare[] = [];
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) { const now = aside.next(pad(axes, ...pressed), waits, 1 / 60); if (now.includes('ask')) waits.answer = true; out.push(...now); }
    return out;
  } };
}

test('a short press asks, and the stick answers once it was in the middle', () => {
  const h = hands();
  // Looks up while it is pressed, and still does after that
  expect(h.for(0.1, [0, -1])).toEqual([]);
  expect(h.for(0.1, [0.3, -0.9], STICK)).toEqual(['ask']);
  expect(h.for(0.5, [0, -1])).toEqual([]);
  h.for(0.05, [0, 0]);
  expect(h.for(0.3, [0.2, 0.9])).toEqual(['down']);
  h.waits.answer = false;
  h.for(0.05, [0, 0]);
  expect(h.for(0.3, [0, 0.9])).toEqual([]);
});

test('held it goes on until it is let go, but not after an answer', () => {
  const h = hands();
  expect(h.for(HELD - 0.05, [0, 0], STICK)).toEqual(['ask']);
  expect(h.for(0.2, [0, 0], STICK)).toEqual(['hold']);
  expect(h.for(3, [0, 0], STICK)).toEqual([]);
  expect(h.for(0.1, [0, 0])).toEqual(['done']);
  expect(h.for(0.1, [0, 0], STICK)).toEqual(['ask']);
  expect(h.for(0.02, [0, 0], STICK, UP)).toEqual(['up']);
  h.waits.answer = false;
  expect(h.for(1, [0, 0], STICK)).toEqual([]);
  expect(h.for(0.1, [0, 0])).toEqual([]);
});

test('the fight gets neither the stick as a shield nor the button that throws away', () => {
  const h = hands(), fight = (...pressed: number[]) => readController(h.aside.forFight(pad([0, 0], ...pressed)));
  expect(fight(STICK).block).toBe(false);
  expect(fight(6).block).toBe(true);
  expect(h.for(0.05, [0, 0], LEFT)).toEqual([]);
  expect(fight(LEFT).take).toBe(true);
  h.for(0.05, [0, 0]);
  h.waits.drop = true;
  expect(h.for(0.05, [0, 0], LEFT)).toEqual(['drop']);
  h.waits.drop = false;
  h.for(0.05, [0, 0], LEFT);
  expect(fight(LEFT).take).toBe(false);
  h.for(0.05, [0, 0]);
  expect(fight(LEFT).take).toBe(true);
});
