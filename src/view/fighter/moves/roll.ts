/**
 * Rolling. Whatever is held comes up close in front of the chest and lies across it, along the axis around which the body turns: so it
 * goes neither through the legs nor into the sand, however long it is.
 */
import type { WeaponKind } from '../../../sim';
import { free, hold, type Hand, type Move, type Three } from '../solve';
import { air, stands } from './feet';
import { MOVES } from './index';

const EMPTY = free([0.1, 0.36, -0.34], [0.9, 0.1, -0.5], 30, 15, 'chest');
const across = (right: number, forward: number, up: number): Hand => hold([right, forward, up], [-1, 0, 0.1], [0, 0.9, 0.35], [0.8, -0.2, -0.6], { seen: 'chest', bend: 70 });
/** With both hands on it: the point to the right */
const both = (e: Three, el: Three): Hand => hold([0.15, 0.32, -0.1], [1, 0, 0.1], e, el, { seen: 'chest', bend: 70 });
/** Seen from the root of the collar bone */
export const TUCKS: Record<WeaponKind, Hand> = {
  sword: across(0.2, 0.3, -0.1), axe: across(0.2, 0.3, -0.1), spear: across(0.2, 0.3, -0.1), stone: hold([0.14, 0.32, -0.16], [-0.18, -0.7, 0.69], [0.57, -0.1, 0.82], [-0.06, 0.88, -0.46], { seen: 'chest', bend: 70 }),
  greatsword: both([-0.04, 0.59, 0.81], [-0.33, 0.32, -0.89]), halberd: both([-0.01, 0.96, 0.29], [0.08, -0.87, -0.49]), longSpear: both([-0.07, 0.42, 0.91], [-0.31, -0.26, -0.91]),
  roundShield: hold([0.12, 0.36, -0.12], [0, -0.3, 0.95], [0.1, 0.95, 0.3], [0.8, -0.2, -0.6], { seen: 'chest', bend: 70 }), largeShield: hold([0.12, 0.36, -0.12], [-0.95, 0, 0.3], [0, 0.95, 0.1], [0.17, -0.66, -0.73], { seen: 'chest', bend: 70 }),
};
/** Two things lie one over the other */
const OVER = 0.1;
/** Over the shoulder and up again */
const ROLL: Move = {
  length: 0.45, marks: [0, 0.45],
  hip: [[0, [0, 0, 0.7], [-10, 20, 0]], [0.06, [0, 0.02, 0.52], [-8, 66, 0]], [0.13, [0, 0, 0.42], [-4, 130, 0]], [0.2, [0, -0.02, 0.3], [0, 194, 0]], [0.27, [0, -0.02, 0.3], [0, 262, 0]], [0.33, [0, 0, 0.36], [0, 316, 0]], [0.39, [0.01, 0.02, 0.5], [-10, 366, 0]], [0.45, [0.01, 0, 0.66], [-20, 374, 0]]],
  chest: [[0, [-6, 30, 0]], [0.08, [-10, 58, 0]], [0.28, [-6, 62, 0]], [0.36, [-4, 44, 0]], [0.45, [-6, 24, 0]]],
  head: [[0, [0, 20]], [0.1, [0, 44]], [0.28, [0, 40]], [0.4, [0, 4]]], gaze: [[0, 0.6], [0.07, 0], [0.31, 0], [0.4, 1]],
  right: [[0, EMPTY]], left: [[0, free([-0.1, 0.36, -0.34], [-0.9, 0.1, -0.5], 30, 15, 'chest')]],
  feet: [stands(-0.15, 0.24, 4), stands(0.17, -0.18, -30, 20)],
  air: [air([[0, 0.3], [0.05, 1], [0.32, 1], [0.41, 0]], [0, -0.03, -0.22, -0.62, 30], [0.1, 0, 0.2, -0.5, 35], [0.2, 0.02, 0.34, -0.36, 20], [0.32, 0, 0.34, -0.42, 0]),
    air([[0, 0.3], [0.04, 1], [0.34, 1], [0.43, 0]], [0, 0.03, -0.45, -0.6, 40], [0.1, 0.02, 0, -0.66, 45], [0.2, 0, 0.3, -0.42, 25], [0.34, 0, 0.16, -0.42, 10])],
  sand: [[0, 0], [0.07, 1], [0.32, 1], [0.41, 0]],
};

const known = new Map<string, Move>();
/** The roll of the hand that holds this, written for the right one. over: the other hand holds something as well. */
export function rollOf(kind: WeaponKind | null, over: boolean): Move {
  const key = `${kind} ${over}`, there = known.get(key);
  if (there) return there;
  if (!kind) { known.set(key, ROLL); return ROLL; }
  const { tilt, second } = MOVES[kind], tuck = TUCKS[kind], [r, f, u] = tuck.p, made: Move = {
    ...ROLL, tilt, right: [[0, over ? { ...tuck, p: [r, f, u + OVER] } : tuck]], ...(second ? { left: undefined, second: { below: second.below, elbow: [[0, kind === 'greatsword' ? [-0.63, 0.28, 0.73] : [-0.98, -0.16, -0.08]]] } } : {}),
  };
  known.set(key, made);
  return made;
}
