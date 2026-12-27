/**
 * How somebody wins, by what is in their hands. Everything is written for the right hand holding the weapon. Each one goes on from
 * its beginning to its end and then again from `again` on.
 *
 *   sky    the weapon goes up, again and again, or the fist
 *   clang  both hands are full: they are struck together three times, then the arms go wide
 *   boot   a foot on the one who lies there, see triumph.ts for the way there
 *   roar   both arms up and the head back. With something for two hands: held across above the head
 *   joy    a jump, before the way of whoever has won the whole match
 */
import type { WeaponKind } from '../../../sim';
import { WEAPONS } from '../../../sim';
import { free, hold, type Hand, type Move, type Steps } from '../solve';
import { MOVES } from './index';
import { EMPTY } from './fists';
import { CHEST, HIP } from './stand';

export const WAYS = ['sky', 'clang', 'boot', 'roar'] as const;
export type Way = (typeof WAYS)[number];
export interface Winning { move: Move; again: number; fists: boolean }

const isShield = (kind: WeaponKind | null): boolean => !!kind && !!WEAPONS[kind].shield;
const isTwo = (kind: WeaponKind | null): boolean => !!kind && WEAPONS[kind].hands === 2;
/** The same for the left hand */
const left = (h: Hand): Hand => ({ ...h, p: [-h.p[0], h.p[1], h.p[2]], d: [-h.d[0], h.d[1], h.d[2]], e: [-h.e[0], h.e[1], h.e[2]], el: [-h.el[0], h.el[1], h.el[2]] });
const stands = (right: number, forward: number, yaw: number, from: number, to: number, was: readonly [number, number, number]): Steps => ({ steps: [[0, from, [was[0], was[1]]], [to, 9, [right, forward]]], yaw: [[0, was[2]], [from, was[2]], [to, yaw]] });
const L = [-0.15, 0.24, 4] as const, R = [0.17, -0.2, -48] as const;
/** Both feet beside each other, wide */
const WIDE: Move['feet'] = [stands(-0.24, 0.06, 16, 0.08, 0.26, L), stands(0.24, 0.02, -18, 0.2, 0.4, R)];

/** The other hand, right or left: down at the side, a little away from the body. As seen for the right one. */
const beside = (kind: WeaponKind | null): Hand => {
  if (!kind) return free([0.54, 0.02, 1.0], [0.6, -0.8, 0]);
  if (isShield(kind)) return MOVES[kind].carry.back;
  return hold([0.52, 0.12, 1.0], [0.35, 0.7, -0.5], [0.3, 0.5, 0.8], [0.7, -0.7, 0]);
};
/** Up and out to the side */
const wide = (kind: WeaponKind | null, out = 0.66, up = 1.88): Hand => {
  if (!kind) return free([out, 0.06, up], [0.7, -0.6, -0.3], 10, 0);
  if (kind === 'roundShield') return hold([out - 0.02, 0.12, up - 0.1], [0.3, -0.1, 0.95], [0.4, 0.85, 0.1], [0.7, -0.6, -0.3], { bend: 65 });
  if (kind === 'largeShield') return hold([out - 0.01, 0.1, up - 0.4], [-0.85, 0.35, 0.3], [0.3, 0.9, 0.1], [0.7, -0.6, -0.3], { bend: 65 });
  return hold([out, 0.08, up], [0.55, 0.1, 0.82], [0.8, 0.1, -0.5], [0.7, -0.6, -0.3], { bend: 60 });
};
const carry = (kind: WeaponKind | null): Hand => (kind ? MOVES[kind].carry : EMPTY).back;
const ready = (kind: WeaponKind | null): Hand => left((kind ? MOVES[kind].carry : EMPTY).front);

/** With both hands on it, on the way up: far enough in front that no arm goes through the chest */
const BOTH = hold([0.2, 0.6, 1.3], [0.3, 0.1, 0.95], [0, 0.85, -0.5], [0.8, -0.5, -0.3]);
const SKY = 0.6;
function sky(main: WeaponKind | null, other: WeaponKind | null): Winning {
  // On a long pole the left hand is far below the right one: both in front of the chest, not beside the neck
  const long = !!main && (MOVES[main].second?.below ?? 0) > 0.4;
  const tall = long ? hold([0.22, 0.42, 1.98], [0.22, -0.08, 0.97], [0.2, 0.95, 0.05], [0.8, -0.5, 0.1]) : main ? hold([0.34, 0.12, 2.06], [0.3, 0.16, 0.94], [0.3, 0.9, -0.2], [0.8, -0.5, 0.1]) : free([0.3, 0.14, 2.12], [0.9, -0.3, 0], 20, 0);
  const lower = long ? hold([0.22, 0.46, 1.64], [0.26, 0.12, 0.95], [0.2, 0.95, -0.1], [0.9, -0.4, -0.2]) : main ? hold([0.42, 0.18, 1.66], [0.34, 0.26, 0.9], [0.3, 0.85, -0.3], [0.9, -0.4, -0.2]) : free([0.4, 0.18, 1.62], [0.9, -0.4, 0], 20, 0), rest = left(beside(other));
  return { again: SKY, fists: true, move: {
    length: 2.4, marks: [0, 2.4],
    hip: [[0, ...HIP], [0.3, [0, -0.02, 0.76], [-14, 10, 0]], [SKY, [0.03, 0.02, 0.945], [-10, -7, 3]], [1.05, [0.02, 0, 0.86], [4, 2, 0]], [1.5, [0, 0.02, 0.945], [14, -7, -3]], [1.95, [0.02, 0, 0.86], [0, 2, 0]], [2.4, [0.03, 0.02, 0.945], [-10, -7, 3]]],
    chest: [[0, CHEST], [0.3, [-12, 24, 0]], [SKY, [-6, -20, -7]], [1.05, [0, -2, 0]], [1.5, [6, -20, -7]], [1.95, [0, -2, 0]], [2.4, [-6, -20, -7]]], head: [[0, [0, 3]], [0.3, [0, 14]], [SKY, [-20, -22]], [1.05, [0, -6]], [1.5, [22, -22]], [1.95, [0, -6]], [2.4, [-20, -22]]],
    right: [[0, carry(main)], [0.3, isTwo(main) ? BOTH : main ? hold([0.42, 0.24, 1.12], [0.1, 0.5, 0.85], [0.1, 0.85, -0.5], [0.8, -0.5, -0.3]) : free([0.36, 0.2, 1.06], [0.7, -0.7, 0], 20, 0)], [SKY, tall], [1.05, lower], [1.5, tall], [1.95, lower], [2.4, tall]],
    left: [[0, ready(other)], [SKY, rest], [2.4, rest]],
    feet: [stands(-0.18, 0.08, 14, 0.12, 0.36, L), stands(0.19, -0.04, -20, 0.3, 0.52, R)],
  } };
}

const BEATS = [0.5, 0.86, 1.22] as const, CLANG = 0.3;
function clang(main: WeaponKind | null, other: WeaponKind | null): Winning {
  const met = other === 'largeShield' ? hold([0.26, 0.44, 1.12], [-0.9, 0.3, 0.1], [0.25, 0.95, 0.1], [0.85, -0.3, -0.5]) : hold([0.26, 0.44, 1.18], [0.05, -0.3, 0.95], [-0.1, 0.95, 0.3], [0.85, -0.3, -0.6]);
  const blade = hold([0.2, 0.44, 1.12], [-0.3, 0.42, 0.85], [-0.85, 0.4, -0.3], [0.85, -0.4, -0.4], { bend: 60 }), holds = isShield(other) ? met : blade, away: Hand = { ...holds, p: [holds.p[0] + 0.16, holds.p[1] - 0.06, holds.p[2] - 0.04] };
  const out = hold([0.56, 0.34, 1.2], [0.5, 0.35, 0.8], [-0.3, 0.9, -0.3], [0.85, -0.5, -0.2], { bend: 60 });
  const hips = BEATS.flatMap((t) => [[t - 0.17, [0, -0.02, 0.86], [0, 4, 0]], [t, [0, 0.04, 0.8], [0, 10, 0]]] as const), chests = BEATS.flatMap((t) => [[t - 0.17, [-12, 2, 0]], [t, [6, 12, 0]]] as const);
  return { again: CLANG, fists: true, move: {
    length: 2.7, marks: [0, 2.7], tilt: main ? MOVES[main].tilt : undefined, tiltLeft: other ? MOVES[other].tilt : undefined,
    hip: [[0, ...HIP], ...hips, [1.6, [0, -0.01, 0.93], [0, -6, 0]], [2.2, [0, -0.01, 0.935], [0, -7, 0]], [2.7, [0, -0.02, 0.86], [0, 4, 0]]],
    chest: [[0, CHEST], ...chests, [1.6, [0, -20, 0]], [2.2, [0, -22, 0]], [2.7, [-12, 2, 0]]], head: [[0, [0, 3]], [0.5, [0, 6]], [1.22, [0, 6]], [1.6, [0, -24]], [2.2, [0, -26]], [2.7, [0, 4]]],
    right: [[0, carry(main)], ...BEATS.flatMap((t) => [[t - 0.17, out], [t, blade]] as const), [1.62, wide(main)], [2.2, wide(main)], [2.7, out]],
    left: [[0, ready(other)], ...BEATS.flatMap((t) => [[t - 0.17, left(away)], [t, left(holds)]] as const), [1.62, left(wide(other))], [2.2, left(wide(other))], [2.7, left(away)]],
    feet: WIDE,
  } };
}

/** So far in front of the winner is what the foot stands on, and so high */
export const BOOT = { far: 0.6, high: 0.24, lands: 0.42 };
function boot(main: WeaponKind | null, other: WeaponKind | null): Winning {
  const down: Hand = isTwo(main) ? BOTH : main ? hold([0.42, 0.26, 1.14], [0.1, 0.7, 0.7], [0.1, 0.7, -0.7], [0.8, -0.5, -0.3]) : free([0.4, 0.2, 1.16], [0.8, -0.6, 0], 20, 0), tall: Hand = isTwo(main) ? hold([0.22, 0.42, 1.98], [0.22, -0.08, 0.97], [0.2, 0.95, 0.05], [0.8, -0.5, 0.1]) : main ? hold([0.42, 0.24, 1.98], [0.34, 0.2, 0.92], [0.3, 0.9, -0.2], [0.8, -0.5, 0.1]) : free([0.4, 0.24, 2.0], [0.9, -0.3, 0], 20, 0);
  // An empty hand on the hip
  const rest = left(other ? beside(other) : free([0.27, 0.04, 1.04], [0.95, -0.3, 0.1], 60, 25)), on = [0.05, 0.12, 0.89] as const;
  return { again: 1.1, fists: false, move: {
    length: 4.1, marks: [0, 4.1],
    hip: [[0, ...HIP], [0.2, [-0.05, 0, 0.88], [-8, -4, 0]], [BOOT.lands, [0, 0.12, 0.86], [-10, 10, 0]], [0.6, [0, 0.14, 0.84], [-12, 14, 0]], [1.1, on, [-12, 5, 0]], [2.6, [0.05, 0.13, 0.875], [-8, 8, 0]], [4.1, on, [-12, 5, 0]]],
    chest: [[0, CHEST], [0.2, [0, 0, 0]], [BOOT.lands, [-4, 18, 0]], [0.6, [-4, 20, 0]], [1.1, [-6, -14, -4]], [2.6, [8, -16, -4]], [4.1, [-6, -14, -4]]], head: [[0, [0, 3]], [0.3, [0, 34]], [0.7, [0, 36]], [1.1, [-14, -14]], [2.6, [26, -14]], [4.1, [-14, -14]]],
    right: [[0, carry(main)], [0.42, down], [0.62, down], [1.1, tall], [2.6, { ...tall, p: [tall.p[0], tall.p[1], tall.p[2] - 0.05] }], [4.1, tall]], left: [[0, ready(other)], [0.5, rest], [4.1, rest]],
    feet: [stands(-0.14, -0.06, 18, 0.02, 0.16, L), { steps: [[0, 0.1, [R[0], R[1]]], [BOOT.lands, 9, [0.06, BOOT.far]]], lift: 0.3, yaw: [[0, R[2]], [BOOT.lands, -14]], up: [[0, 0], [0.1, 0], [0.3, BOOT.high + 0.04], [BOOT.lands, BOOT.high]] }],
  } };
}

const ROAR = 0.7;
function roar(main: WeaponKind | null, other: WeaponKind | null): Winning {
  const two = isTwo(main), across = hold([0.32, 0.14, 1.98], [0.98, 0.02, 0.1], [0, 0.5, 0.86], [0.8, -0.3, -0.4], { bend: 70 }), up = two ? across : wide(main), low = two ? hold([0.2, 0.6, 1.1], [0.6, 0.1, 0.75], [-0.1, 0.9, 0.4], [0.8, -0.5, -0.3], { bend: 70 }) : main ? hold([0.3, 0.36, 1.08], [-0.3, 0.6, 0.74], [-0.2, 0.75, -0.6], [0.8, -0.5, -0.3]) : free([0.26, 0.34, 1.06], [0.85, -0.5, 0], 30, 0);
  const lowLeft = left(other ? carry(other) : free([0.26, 0.34, 1.06], [0.85, -0.5, 0], 30, 0)), upLeft = left(wide(other)), more = (h: Hand, x: number, z: number): Hand => ({ ...h, p: [h.p[0] + x, h.p[1], h.p[2] + z] });
  return { again: ROAR, fists: true, move: {
    length: 3.1, marks: [0, 3.1],
    hip: [[0, ...HIP], [0.34, [0, -0.04, 0.68], [0, 24, 0]], [ROAR, [0, 0.04, 0.9], [0, -9, 0]], [1.1, [0, 0.05, 0.885], [0, -11, 0]], [2.0, [0, 0.05, 0.89], [0, -10, 0]], [2.5, [0, 0, 0.8], [0, 8, 0]], [3.1, [0, 0.04, 0.9], [0, -9, 0]]],
    chest: [[0, CHEST], [0.34, [0, 34, 0]], [ROAR, [0, -26, 0]], [1.1, [4, -30, 0]], [1.55, [-4, -30, 0]], [2.0, [3, -28, 0]], [2.5, [0, 14, 0]], [3.1, [0, -26, 0]]], head: [[0, [0, 3]], [0.34, [0, 34]], [ROAR, [0, -34]], [1.1, [7, -40]], [1.55, [-7, -40]], [2.0, [5, -36]], [2.5, [0, 10]], [3.1, [0, -34]]],
    right: [[0, carry(main)], [0.34, low], [ROAR, up], [1.1, more(up, two ? 0 : 0.05, 0.02)], [2.0, up], [2.5, low], [3.1, up]],
    left: [[0, ready(other)], [0.34, lowLeft], [ROAR, upLeft], [1.1, more(upLeft, -0.05, 0.02)], [2.0, upLeft], [2.5, lowLeft], [3.1, upLeft]],
    feet: WIDE,
  } };
}

/** A jump with everything in the air */
export const JOY = 1.15;
function joy(main: WeaponKind | null, other: WeaponKind | null): Winning {
  // With both hands on it: across in front of the knees, then over the head
  const low = isTwo(main) ? hold([0.3, 0.5, 1.0], [0.6, 0.2, 0.7], [-0.1, 0.9, 0.4], [0.8, -0.5, -0.3], { bend: 70 }) : main ? carry(main) : free([0.36, -0.1, 0.94], [0.6, -0.8, 0], 20, 0), high = isTwo(main) ? hold([0.32, 0.14, 1.98], [0.98, 0.02, 0.1], [0, 0.5, 0.86], [0.8, -0.3, -0.4], { bend: 70 }) : wide(main, 0.5, 2.0), flight = [[0, 0], [0.4, 0], [0.5, 1], [0.76, 1], [0.84, 0]] as const;
  return { again: JOY, fists: true, move: {
    length: JOY, marks: [0, JOY],
    hip: [[0, ...HIP], [0.3, [0, -0.06, 0.6], [0, 30, 0]], [0.44, [0, 0, 0.95], [0, 2, 0]], [0.62, [0, 0, 1.3], [0, -8, 0]], [0.8, [0, 0, 0.93], [0, 2, 0]], [0.92, [0, -0.03, 0.72], [0, 16, 0]], [JOY, [0, 0, 0.88], [0, 2, 0]]],
    chest: [[0, CHEST], [0.3, [0, 30, 0]], [0.46, [0, -12, 0]], [0.62, [0, -24, 0]], [0.92, [0, 12, 0]], [JOY, [0, 0, 0]]], head: [[0, [0, 3]], [0.3, [0, 16]], [0.6, [0, -30]], [0.92, [0, 4]], [JOY, [0, -6]]],
    right: [[0, carry(main)], [0.3, low], [0.56, high], [0.76, high], [JOY, main ? carry(main) : free([0.5, 0.2, 1.3], [0.7, -0.6, 0], 10, 0)]], left: [[0, ready(other)], [0.3, left(other ? carry(other) : free([0.36, -0.1, 0.94], [0.6, -0.8, 0], 20, 0))], [0.56, left(wide(other, 0.5, 2.0))], [0.76, left(wide(other, 0.5, 2.0))], [JOY, left(beside(other))]],
    feet: [stands(-0.17, 0.05, 10, 0.05, 0.2, L), stands(0.17, 0, -14, 0.12, 0.28, R)],
    air: [{ much: flight, places: [[0, -0.05, 0.05, -0.86, 40], [0.62, -0.08, -0.22, -0.66, 60], [0.84, -0.04, 0.04, -0.86, 10]] }, { much: flight, places: [[0, 0.05, 0.05, -0.86, 40], [0.62, 0.08, 0.16, -0.62, 40], [0.84, 0.04, 0.04, -0.86, 10]] }],
  } };
}

const MAKE = { sky, clang, boot, roar, joy }, known = new Map<string, Winning>();
/** Of whoever holds this in the right hand and that in the left one. Something for two hands is in both. */
export function winningOf(way: Way | 'joy', main: WeaponKind | null, other: WeaponKind | null): Winning {
  const key = `${way} ${main} ${other}`, there = known.get(key);
  if (there) return there;
  const made = MAKE[way](main, isTwo(main) ? null : other), second = main && MOVES[main].second, { move } = made;
  made.move = second ? { ...move, left: undefined, tilt: MOVES[main].tilt, second: { below: second.below, elbow: [[0, [-0.8, -0.3, -0.4]]] } } : { ...move, tilt: main ? MOVES[main].tilt : undefined, tiltLeft: other ? MOVES[other].tilt : undefined };
  known.set(key, made);
  return made;
}
/** Which ones there are with this in the hands. Always at least two, so that nobody has to do the same twice in a row. */
export function waysWith([a, b]: readonly [WeaponKind | null, WeaponKind | null], reachable: boolean): Way[] {
  const full = !!a && !!b && !isTwo(a) && a !== 'stone' && b !== 'stone' && !(isShield(a) && isShield(b)), shield = isShield(a) || isShield(b);
  return WAYS.filter((way) => ({ sky: true, clang: full, boot: reachable, roar: !full || !shield })[way]);
}
/** Which hand does what `right` does: the one with the weapon */
export const mainHand = ([a, b]: readonly [WeaponKind | null, WeaponKind | null]): 0 | 1 => (a && !isShield(a) && (!b || isShield(b)) || (!a && isShield(b)) ? 0 : 1);
