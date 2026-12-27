/** On the ground: throwing oneself onto somebody, missing, landing on them, lying below, trying to get up, getting off. */
import { WEAPONS, type WeaponKind } from '../../../sim';
import { free, hold, type Hand, type Move, type Steps, type Three } from '../solve';
import { BELOW, FACE_ARM, FACE_LEFT, FALL_BACK, FALL_FACE, HIGH, HOLDS_DOWN, KNEES, LIFTED, BACK_ARM, BACK_LEFT, GUARD, OTHER, PUNCH, UP_FACE } from './body';
import { air } from './feet';
import { MOVES } from './index';
import { CHEST, HIP } from './stand';

// ---------------------------------------------------------------- the leap
type Right = Move['right'];
/** Off one leg, stretched out flat with the whole weight behind it, the arms first. Nobody knows yet whether somebody is below. */
export const DIVE: Move = {
  length: 1 / 3, marks: [0, 1 / 3],
  hip: [[0, [0, -0.02, 0.7], [-10, 24, 0]], [0.07, [0, 0.05, 0.78], [-4, 42, 0]], [0.16, [0, 0.08, 0.74], [0, 62, 0]], [0.26, [0, 0.06, 0.55], [0, 72, 0]], [1 / 3, [0, 0.03, 0.37], [0, 72, 0]]],
  chest: [[0, [-6, 22, 0]], [0.08, [0, 2, 0]], [0.18, [0, -14, 0]], [1 / 3, [0, -10, 0]]], head: [[0, [0, 12]], [0.16, [0, 18]], [1 / 3, [0, 28]]],
  right: [[0, free([0.42, 0.06, 0.98], [0.7, -0.7, 0])], [0.1, free([0.44, 0.36, 1.2], [0.9, -0.4, -0.2])], [0.21, free([0.3, 0.92, 0.84], [0.9, 0, -0.3], 30)], [1 / 3, free([0.28, 0.86, 0.36], [0.9, 0, 0.1], 40)]],
  left: [[0, free([-0.42, 0.1, 0.96], [-0.7, -0.7, 0])], [0.1, free([-0.44, 0.48, 1.16], [-0.9, -0.3, -0.2])], [0.21, free([-0.32, 0.9, 0.82], [-0.9, 0, -0.3], 30)], [1 / 3, free([-0.32, 0.82, 0.34], [-0.9, 0, 0.1], 40)]],
  feet: KNEES,
  air: [air([[0, 1]], [0, -0.05, 0.14, -0.66, 20], [0.1, -0.06, -0.3, -0.62, 50], [0.2, -0.08, -0.36, -0.66, 60], [1 / 3, -0.08, -0.16, -0.79, 58]), air([[0, 1]], [0, 0.04, -0.16, -0.74, 45], [0.1, 0.05, -0.1, -0.82, 58], [0.2, 0.07, -0.18, -0.79, 60], [1 / 3, 0.08, -0.3, -0.7, 60])],
};
/** Where the elbow of the second hand points: outwards, for in front of them is the sand */
const UNDER: Move['second'] = { below: 0, elbow: [[0, [-0.7, 0, -0.7]]] };
const OUT: Move['second'] = { below: 0, elbow: [[0, [-0.9, -0.4, 0.25]]] };
/** With a blade: the point goes first */
const BLADE = hold([0.24, 0.86, 0.44], [0.12, 0.95, 0.24], [0, 0.24, -0.95], [0.9, -0.3, 0.1], { bend: 70 });
const DIVE_STAB: Move = { ...DIVE, second: UNDER, right: [[0, hold([0.34, 0.2, 1.0], [0.1, 0.85, 0.5], [0, 0.5, -0.85], [0.9, -0.4, 0], { bend: 70 })], [0.16, hold([0.26, 0.84, 0.98], [0.12, 0.9, 0.4], [0, 0.4, -0.9], [0.9, -0.3, 0], { bend: 70 })], [1 / 3, BLADE]] };
/** A pole goes across, so that it does not dig itself in */
const ACROSS = hold([0.28, 0.9, 0.44], [0.96, 0.2, 0.12], [-0.3, 0.94, 0], [0.9, -0.2, -0.2], { bend: 70 });
const DIVE_BUTT: Move = { ...DIVE, exact: true, second: OUT, right: [[0, hold([0.12, 0.44, 1.08], [0.5, 0.5, 0.7], [-0.1, 0.8, -0.55], [0.9, -0.3, -0.4], { bend: 70 })], [0.06, hold([0.16, 0.72, 1.2], [0.7, 0.55, 0.45], [-0.2, 0.85, -0.4], [0.9, -0.3, -0.3], { bend: 70 })], [0.16, hold([0.16, 0.84, 0.98], [0.86, 0.4, 0.3], [-0.3, 0.9, -0.2], [0.9, -0.3, -0.3], { bend: 70 })], [1 / 3, ACROSS]] };

/** Nobody there: flat onto the chest, it throws them up once more, the legs whip over. Then dazed, the hands look for the ground. */
export const MISS: Move = {
  length: 0.7, marks: [0, 0.2],
  hip: [[0, [0, 0.03, 0.34], [0, 76, 0]], [0.05, [0, 0.05, 0.17], [0, 94, 0]], [0.12, [0, 0.09, 0.21], [0, 84, 3]], [0.21, [0, 0.1, 0.14], [0, 91, 0]], [0.45, [0, 0.07, 0.13], [3, 89, 2]], [0.7, [0, 0.02, 0.14], [0, 88, 0]]],
  chest: [[0, [0, -10, 0]], [0.05, [0, -18, 0]], [0.12, [0, 4, 0]], [0.21, [0, -4, 0]], [0.44, [6, -14, 0]], [0.7, [0, -6, 0]]], head: [[0, [0, -34]], [0.05, [0, -36]], [0.12, [10, 14]], [0.24, [34, 4]], [0.42, [6, -26]], [0.52, [-20, -20]], [0.62, [16, -20]], [0.7, [4, -16]]], gaze: [[0, 0]],
  right: [[0, free([0.32, 0.86, 0.3], [0.9, 0, 0.1], 40)], [0.05, free([0.42, 0.86, 0.09], [0.9, 0.1, 0.3], 50, 0)], [0.12, free([0.46, 0.84, 0.16], [0.9, 0, 0.3], 50, 0)], [0.22, free([0.46, 0.8, 0.07], [0.9, 0.2, 0.1], 60, 0)], [0.44, FACE_ARM], [0.7, free([0.34, 0.6, 0.07], [0.9, -0.3, 0.2], 50, 0)]],
  left: [[0, free([-0.34, 0.82, 0.28], [-0.9, 0, 0.1], 40)], [0.05, free([-0.46, 0.78, 0.09], [-0.9, 0.1, 0.3], 50, 0)], [0.12, free([-0.5, 0.74, 0.15], [-0.9, 0, 0.3], 50, 0)], [0.22, free([-0.52, 0.66, 0.07], [-0.9, 0.1, 0.1], 60, 0)], [0.5, free([-0.44, 0.44, 0.07], [-0.8, -0.3, 0.3], 60, 0)], [0.7, free([-0.36, 0.44, 0.07], [-0.8, -0.4, 0.3], 50, 0)]],
  feet: KNEES,
  air: [air([[0, 1]], [0, -0.08, -0.16, -0.79, 58], [0.07, -0.08, -0.3, -0.72, 55], [0.15, -0.08, -0.44, -0.58, 50], [0.28, -0.06, -0.05, -0.83, 58], [0.7, -0.1, 0.02, -0.78, 55]), air([[0, 1]], [0, 0.08, -0.3, -0.7, 60], [0.08, 0.08, -0.42, -0.6, 55], [0.17, 0.08, -0.52, -0.48, 50], [0.32, 0.05, -0.05, -0.83, 58], [0.7, 0.05, -0.05, -0.83, 58])],
  sand: [[0, 0], [0.05, 1], [0.1, 0.1], [0.14, 0.1], [0.21, 1], [0.7, 1]],
};

/** What is in the hand comes down flat, for the point went first: a blade ahead of them, a pole across beyond the head, a shield under the arm */
const lay = (p: Three, d: Three, e: Three): Hand => hold(p, d, e, [0.9, -0.4, 0.25], { bend: 80 });
const BLADE_LIES = lay([0.32, 0.94, 0.06], [0.1, 0.99, 0.02], [0.99, -0.1, 0]), POLE_LIES = lay([0.3, 0.98, 0.07], [0.995, 0.06, 0.02], [-0.06, 0.995, 0]);
const ROUND_LIES = lay([0.52, 0.66, 0.12], [0, 1, 0], [0, 0, 1]), LARGE_LIES = lay([0.52, 0.66, 0.12], [-1, 0, 0], [0, 0, 1]);
const lying = (from: Hand, lies: Hand): Move => ({ ...MISS, second: OUT, right: [[0, from], [0.05, lies], [0.12, { ...lies, p: [lies.p[0], lies.p[1], lies.p[2] + 0.06] }], [0.2, lies], [0.7, lies]] });
const FLAT = { blade: lying(BLADE, BLADE_LIES), pole: { ...lying(ACROSS, POLE_LIES), exact: true }, roundShield: lying(free([0.32, 0.86, 0.3], [0.9, 0, 0.1], 40), ROUND_LIES), largeShield: lying(free([0.32, 0.86, 0.3], [0.9, 0, 0.1], 40), LARGE_LIES) };
/** And from there up again */
const rises = (lies: Hand, mid: Hand): Move => ({ ...UP_FACE, second: OUT, right: [[0, lies], [0.1, { ...lies, p: [lies.p[0], lies.p[1] - 0.08, lies.p[2] + 0.12] }], [0.24, mid], [0.4, GUARD]] });
const RISES = {
  blade: rises(BLADE_LIES, hold([0.4, 0.62, 0.6], [0.1, 0.9, 0.42], [0, 0.42, -0.9], [0.9, -0.4, 0], { bend: 70 })),
  pole: { exact: true, ...rises(POLE_LIES, hold([0.2, 0.74, 0.7], [0.9, 0.3, 0.3], [-0.3, 0.9, 0], [0.9, -0.3, -0.2], { bend: 70 })) },
  roundShield: rises(ROUND_LIES, hold([0.42, 0.52, 0.66], [0, 0.5, 0.86], [0, 0.86, -0.5], [0.9, -0.3, -0.2], { bend: 70 })), largeShield: rises(LARGE_LIES, hold([0.5, 0.62, 0.8], [-1, 0, 0], [0, 0.7, 0.7], [0.9, -0.3, -0.2], { bend: 70 })),
};
const known = new Map<string, Move>();
/** Whoever is up again, or not in the air yet, holds it as they do while they stand */
function carried(name: 'jump' | 'up' | 'off', move: Move, kind: WeaponKind): Move {
  const key = `${name} ${kind}`, there = known.get(key), { back } = MOVES[kind].carry;
  if (there) return there;
  const made: Move = { ...move, right: name === 'jump' ? [[0, back], ...move.right.slice(1)] : [...move.right.slice(0, -1), [move.length, back]] };
  known.set(key, made);
  return made;
}
export function diveOf(kind: WeaponKind | null): Move {
  if (!kind || WEAPONS[kind].strike.effect !== 'kill') return DIVE;
  // Spears lie low while they stand: from there one would turn the wrist too far, the other end would go through the belly
  const dive = isPole(kind) ? DIVE_BUTT : DIVE_STAB;
  return kind === 'spear' || kind === 'longSpear' ? dive : carried('jump', dive, kind);
}
const isPole = (kind: WeaponKind): boolean => !!MOVES[kind].leads;
/** How something in the hand lies there, and how it comes up again. null: like an empty hand. */
export function flatOf(kind: WeaponKind | null, up: boolean): Move {
  const all = up ? RISES : FLAT;
  if (!kind || kind === 'stone') return up ? UP_FACE : MISS;
  const long = isPole(kind) ? all.pole : all.blade, one = kind === 'roundShield' || kind === 'largeShield' ? all[kind] : long;
  return up ? carried('up', one, kind) : one;
}

/** Somebody there: the knees go down at both sides of them, the weight goes on forwards over the hands, then up with the fist */
const landing = (right: Right): Move => ({
  length: 0.35, marks: [0, 0.1],
  hip: [[0, [0, 0, 0.42], [0, 56, 0]], [0.07, [0, 0.06, 0.34], [0, 44, 0]], [0.13, [0, 0.12, 0.36], [2, 34, 0]], [0.24, [0, 0.1, 0.43], [-12, 18, 0]], [0.35, PUNCH.hip[0]![1], [-20, 10, 0]]],
  chest: [[0, [0, 0, 0]], [0.08, [0, 36, 0]], [0.14, [0, 40, 0]], [0.25, [-18, 24, 0]], [0.35, [-26, 16, 0]]], head: [[0, [0, 34]], [0.08, [0, 56]], [0.24, [0, 42]], [0.35, [0, 40]]],
  right, left: [[0, free([-0.3, 0.8, 0.44], [-0.9, 0, 0.1], 40, 10)], [0.08, free([-0.2, 0.7, 0.32], [-0.9, -0.1, 0.2], 40, 10)], [0.2, HOLDS_DOWN], [0.35, HOLDS_DOWN]],
  feet: KNEES, air: [air([[0, 1], [0.1, 1], [0.17, 0]], [0, -0.14, -0.24, -0.72, 60], [0.09, -0.26, -0.26, -0.42, 74]), air([[0, 1], [0.1, 1], [0.18, 0]], [0, 0.14, -0.34, -0.64, 60], [0.1, 0.26, -0.28, -0.4, 74])],
});
const RAISED = PUNCH.right[PUNCH.right.length - 1]![1] as Hand;
export const LAND = landing([[0, free([0.28, 0.84, 0.44], [0.9, 0, 0.1], 40)], [0.08, free([0.18, 0.72, 0.32], [0.9, -0.1, 0.2], 40, 10)], [0.15, free([0.24, 0.62, 0.42], [0.9, -0.3, 0.2], 40, 10)], [0.27, free([0.42, 0, 1.2], [0.9, -0.5, 0], 20, 0)], [0.35, RAISED]]);
export const LAND_STAB = landing([[0, BLADE], [0.1, hold([0.36, 0.56, 0.7], [0.14, 0.9, 0.3], [0, 0.3, -0.9], [0.9, -0.3, 0.1], { bend: 70 })], [0.28, HIGH], [0.35, HIGH]]);
export const LAND_BUTT: Move = { exact: true, ...landing([[0, ACROSS], [0.08, hold([0.2, 0.74, 0.8], [0.96, 0.2, 0.16], [-0.2, 0.95, 0], [0.9, -0.3, -0.2], { bend: 70 })], [0.19, hold([0.16, 0.56, 1.4], [0.55, 0.1, 0.82], [-0.1, 0.99, 0], [0.9, -0.3, -0.2], { bend: 70 })], [0.3, LIFTED], [0.35, LIFTED]]) };

/** Somebody has landed on them: folded around the knees, no air left, the head falls back. Goes over into BELOW. */
export const CRUSHED: Move = {
  length: 0.5, marks: [0, 0.1],
  hip: [[0, [0, 0, 0.13], [0, -88, 0]], [0.06, [0, 0, 0.12], [0, -80, 0]], [0.18, [0, 0, 0.13], [3, -91, 0]], [0.5, [0, 0, 0.13], [0, -88, 0]]],
  chest: [[0, [0, 8, 0]], [0.06, [0, 40, 0]], [0.18, [4, -4, 0]], [0.3, [0, 6, 0]], [0.5, [0, 14, 0]]], head: [[0, [0, 6]], [0.06, [0, 34]], [0.17, [10, -26]], [0.3, [14, -12]], [0.5, [0, 12]]], gaze: [[0, 0]],
  right: [[0, free([0.5, -0.2, 0.16], [0.6, -0.3, 0.5])], [0.07, free([0.42, 0.06, 0.52], [0.9, -0.2, 0.2])], [0.2, free([0.5, -0.3, 0.34], [0.8, 0, 0.3])], [0.5, BELOW.right[0]![1] as Hand]],
  left: [[0, free([-0.5, -0.1, 0.16], [-0.6, -0.3, 0.5])], [0.07, free([-0.42, 0.1, 0.5], [-0.9, -0.2, 0.2])], [0.2, free([-0.52, -0.24, 0.32], [-0.8, 0, 0.3])], [0.5, BELOW.left![0]![1] as Hand]],
  feet: KNEES, air: [air([[0, 1]], [0, -0.08, 0.1, -0.8, -30], [0.08, -0.1, 0.46, -0.6, -10], [0.24, -0.08, 0.1, -0.81, -30], [0.5, -0.06, 0.04, -0.83, -32]), air([[0, 1]], [0, 0.08, 0.14, -0.78, -30], [0.08, 0.1, 0.5, -0.54, -10], [0.26, 0.1, 0.16, -0.74, -25], [0.5, 0.1, 0.24, -0.62, -20])],
  sand: [[0, 1]],
};

/** Off whoever lies there: both hands push, one foot after the other goes over them */
const over = (side: 1 | -1, up: number, down: number, forward: number, yaw: number): Steps => ({
  steps: [[0, up, [side * 0.27, -0.3]], [down, 9, [side * 0.16, forward]]], lift: 0.16, yaw: [[0, side * -6], [up, side * -6], [down, yaw]], heel: [[0, 74], [up, 74], [down, 0]],
});
export const GETS_OFF: Move = {
  length: 0.5, marks: [0, 0.5],
  hip: [[0, [0, 0.07, 0.46], [-16, 14, 0]], [0.12, [0, 0.12, 0.52], [-8, 40, 0]], [0.26, [0.03, 0.06, 0.68], [-18, 34, 3]], [0.38, [0.03, -0.02, 0.78], [-26, 14, 1]], [0.5, HIP[0], HIP[1]]],
  chest: [[0, [-16, 22, 0]], [0.12, [0, 32, 0]], [0.28, [-8, 28, 0]], [0.5, CHEST]], head: [[0, [0, 40]], [0.2, [0, 28]], [0.4, [0, 6]], [0.5, [0, 3]]],
  right: [[0, free([0.3, 0.3, 0.8], [0.9, -0.4, 0], 20)], [0.12, free([0.2, 0.62, 0.4], [0.9, -0.2, 0.1], 40)], [0.24, free([0.3, 0.52, 0.66], [0.9, -0.4, -0.1], 30)], [0.5, GUARD]],
  left: [[0, HOLDS_DOWN], [0.12, free([-0.2, 0.62, 0.38], [-0.9, -0.2, 0.1], 40)], [0.24, free([-0.28, 0.52, 0.66], [-0.9, -0.4, -0.1], 30)], [0.5, OTHER]],
  feet: [over(-1, 0.1, 0.28, 0.24, 4), over(1, 0.24, 0.44, -0.2, -48)],
};

/** The blade comes out at the side of them, a pole stays upright beside the head */
const OFF_STAB: Move = { ...GETS_OFF, right: [[0, { ...HIGH, p: [0.32, 0.4, 1.36] }], [0.12, hold([0.4, 0.44, 1.24], [0.3, 0.85, -0.3], [0, 0.3, 0.95], [0.9, -0.4, 0.1], { bend: 70 })], [0.27, hold([0.42, 0.42, 1.1], [0.2, 0.95, 0.3], [0.97, -0.2, 0], [0.9, -0.4, 0], { bend: 70 })], [0.5, GUARD]] };
const HALFWAY = hold([0.08, 0.48, 1.36], [0.03, -0.14, 0.99], [0, 0.99, 0.14], [0.9, -0.3, -0.2], { bend: 70 });
const OFF_BUTT: Move = { ...GETS_OFF, right: [[0, HALFWAY], [0.14, LIFTED], [0.28, hold([0.14, 0.46, 1.44], [0.16, 0.12, 0.98], [0, 0.99, -0.12], [0.9, -0.3, -0.3], { bend: 70 })], [0.5, GUARD]] };
export function offOf(kind: WeaponKind | null): Move {
  if (!kind || WEAPONS[kind].strike.effect !== 'kill') return GETS_OFF;
  return isPole(kind) ? carried('off', OFF_BUTT, kind) : carried('off', OFF_STAB, kind);
}

// ---------------------------------------------------------------- 2.6 seconds on the ground
/** Everything of the fall but its last key, where it only lies */
const falls = <T extends readonly (readonly unknown[])[]>(keys: T, until = 0.9): T[number][] => keys.filter((key) => (key[0] as number) < until);
const PROP = free([0.5, -0.42, 0.08], [0.6, -0.7, 0.3], 0, 0), RIBS = free([-0.16, 0.04, 0.32], [-0.8, -0.3, 0.1], 20, 10);
/** Tries to sit up over one elbow and falls back, turns to the side, gathers the knees */
export const DOWN_BACK: Move = {
  ...FALL_BACK, length: 2.6, marks: [0, 2.6],
  hip: [...falls(FALL_BACK.hip), [0.72, [0, 0, 0.13], [3, -89, 0]], [1.05, [0, 0, 0.15], [-6, -80, 4]], [1.28, [0, 0, 0.15], [-8, -76, 5]], [1.46, [0, 0, 0.13], [2, -91, 0]], [1.62, [0, 0, 0.13], [3, -87, 0]], [1.95, [0, 0, 0.15], [12, -82, -9]], [2.28, [0, 0, 0.16], [-6, -72, 5]], [2.6, [0, 0, 0.13], [-2, -84, 1]]],
  chest: [...falls(FALL_BACK.chest), [0.72, [4, 6, 0]], [1.05, [-10, 24, 4]], [1.28, [-12, 30, 5]], [1.46, [4, -4, 0]], [1.62, [4, 4, 0]], [1.95, [16, 18, -8]], [2.28, [-10, 32, 4]], [2.6, [-3, 18, 0]]],
  head: [...falls(FALL_BACK.head), [0.8, [-14, 0]], [1.05, [0, 24]], [1.28, [-6, 28]], [1.47, [8, -14]], [1.7, [24, 4]], [1.95, [28, 8]], [2.28, [-6, 24]], [2.6, [10, 8]]],
  right: [...falls(FALL_BACK.right), [0.72, BACK_ARM], [1.0, PROP], [1.3, PROP], [1.48, BACK_ARM], [1.68, BACK_ARM], [1.95, free([0.34, -0.06, 0.4], [0.8, -0.4, 0.1], 20, 10)], [2.24, PROP], [2.6, BACK_ARM]],
  left: [...falls(FALL_BACK.left!), [0.62, BACK_LEFT], [0.92, RIBS], [1.3, RIBS], [1.5, BACK_LEFT], [1.9, free([-0.5, -0.34, 0.08], [-0.6, -0.6, 0.4], 0, 0)], [2.3, RIBS], [2.6, BACK_LEFT]],
  air: [{ much: FALL_BACK.air![0].much, places: [...falls(FALL_BACK.air![0].places), [0.8, -0.1, 0.24, -0.62, -20], [1.1, -0.08, 0.38, -0.48, -10], [1.3, -0.08, 0.38, -0.48, -10], [1.5, -0.1, 0.12, -0.78, -28], [1.95, -0.08, 0.3, -0.56, -15], [2.6, -0.1, 0.24, -0.62, -20]] },
    { much: FALL_BACK.air![1].much, places: [...falls(FALL_BACK.air![1].places), [0.8, 0.06, 0.04, -0.83, -32], [1.15, 0.08, 0.2, -0.7, -20], [1.5, 0.06, 0.04, -0.83, -32], [2.0, 0.1, 0.36, -0.5, -15], [2.3, 0.1, 0.36, -0.5, -15], [2.6, 0.06, 0.12, -0.78, -28]] }],
};
const PRESS = free([0.32, 0.5, 0.1], [0.8, -0.5, 0.4], 40), PRESS_LEFT = free([-0.32, 0.46, 0.12], [-0.8, -0.5, 0.4], 40);
/** The hands are lifted on their way there */
const OVER = free([0.38, 0.6, 0.21], [0.85, -0.2, 0.4], 45, 5), OVER_LEFT = free([-0.42, 0.42, 0.23], [-0.85, -0.4, 0.4], 45, 5);
/** Presses themselves up, the arms give way, crawls a hand's breadth, presses again */
export const DOWN_FACE: Move = {
  ...FALL_FACE, length: 2.6, marks: [0, 2.6],
  hip: [...falls(FALL_FACE.hip), [0.76, [0, 0, 0.13], [0, 89, 0]], [1.08, [0, -0.02, 0.2], [-4, 80, 2]], [1.3, [0, -0.02, 0.21], [-5, 79, 2]], [1.46, [0, 0, 0.13], [0, 91, 0]], [1.65, [0, 0, 0.13], [2, 89, 0]], [1.95, [0, 0.03, 0.14], [8, 88, -5]], [2.3, [0, 0, 0.19], [-5, 81, 2]], [2.6, [0, 0, 0.14], [0, 88, 0]]],
  chest: [...falls(FALL_FACE.chest), [0.76, [0, 0, 0]], [1.08, [0, -22, 0]], [1.3, [0, -26, 0]], [1.46, [0, 2, 0]], [1.65, [0, 0, 0]], [1.95, [10, -8, 0]], [2.3, [-4, -22, 0]], [2.6, [0, -4, 0]]],
  head: [...falls(FALL_FACE.head), [0.78, [34, -4]], [1.08, [0, -24]], [1.3, [-8, -8]], [1.47, [-34, 6]], [1.65, [-38, 0]], [1.95, [-10, -22]], [2.3, [6, -26]], [2.6, [20, -8]]],
  right: [...falls(FALL_FACE.right), [0.72, FACE_ARM], [0.88, OVER], [1.04, PRESS], [1.3, PRESS], [1.4, OVER], [1.54, FACE_ARM], [1.68, FACE_ARM], [1.92, free([0.34, 0.84, 0.07], [0.9, 0.1, 0.1], 60, 0)], [2.24, PRESS], [2.6, FACE_ARM]],
  left: [...falls(FALL_FACE.left!), [0.7, FACE_LEFT], [0.86, OVER_LEFT], [1.14, PRESS_LEFT], [1.27, PRESS_LEFT], [1.4, OVER_LEFT], [1.56, FACE_LEFT], [1.92, FACE_LEFT], [2.08, OVER_LEFT], [2.24, PRESS_LEFT], [2.6, FACE_LEFT]],
  air: [{ much: FALL_FACE.air![0].much, places: [...falls(FALL_FACE.air![0].places), [0.8, -0.06, -0.05, -0.83, 58], [1.15, -0.08, 0.1, -0.74, 55], [1.48, -0.06, -0.05, -0.83, 58], [1.95, -0.2, 0.06, -0.62, 50], [2.3, -0.06, -0.02, -0.82, 58], [2.6, -0.06, -0.05, -0.83, 58]] },
    { much: FALL_FACE.air![1].much, places: [...falls(FALL_FACE.air![1].places), [1.6, 0.05, -0.05, -0.83, 58], [1.95, 0.06, -0.2, -0.78, 58], [2.3, 0.08, 0.1, -0.74, 55], [2.6, 0.05, -0.05, -0.83, 58]] }],
  sand: [[0, 0], [0.22, 0.2], [0.33, 1], [0.8, 1], [1.04, 0], [1.32, 0], [1.46, 1], [2.02, 1], [2.24, 0], [2.36, 0], [2.6, 1]],
};
