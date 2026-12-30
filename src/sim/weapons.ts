/** Every number of every weapon. The table is the one of docs/rules.md, change both. Seconds, metres, radians. */
import { THROW, TURNS } from './numbers';
import type { WeaponKind } from './types';

const DEG = Math.PI / 180;

/** What a hit does: push, knock down, or kill */
export type Effect = 'push' | 'down' | 'kill' | 'stone';

/** A strike, a punch or a bash. Reach from the middle of the gladiator, arc the whole angle in front. */
export interface Strike { windup: number; active: number; recover: number; reach: number; arc: number; effect: Effect }

export interface Throw {
  /** Seconds until it leaves the hand, for all to see */
  windup: number;
  speed: number;
  /** turning: the blade half kills, the other knocks down. point: point first, sticks in walls. disc: flat, both halves the same. */
  way: 'turning' | 'point' | 'disc';
  spin: number;                                     // radians per second
  effect: Effect;
}

export interface Weapon {
  hands: 1 | 2;
  strike: Strike;                                   // of a shield: the bash
  throw: Throw;
  /** Only shields: the whole angle that is covered, and how fast one walks behind it */
  shield: { arc: number; walk: number } | null;
  walk: number;                                     // m/s while it is held
  breaksBlock: boolean;                             // the shield is gone, and the one behind it staggers for long
  tearsShield: boolean;                             // out of the hand
}

const strike = (windup: number, active: number, recover: number, reach: number, arc: number, effect: Effect): Strike => ({ windup, active, recover, reach, arc: arc * DEG, effect });
const turning = (speed: number, windup = THROW.windup): Throw => ({ windup, speed, way: 'turning', spin: TURNS * 2 * Math.PI, effect: 'kill' });
const point = (speed: number, windup = 0.24): Throw => ({ windup, speed, way: 'point', spin: 0, effect: 'kill' });
const disc = (speed: number, windup = THROW.windup): Throw => ({ windup, speed, way: 'disc', spin: TURNS * 2 * Math.PI, effect: 'down' });

const ONE = { hands: 1, shield: null, walk: 4.4, breaksBlock: false, tearsShield: false } as const;
const TWO = { hands: 2, shield: null, walk: 4.0, breaksBlock: false, tearsShield: false } as const;

export const FIST: Strike = strike(0.10, 0.08, 0.20, 0.95, 60, 'push');

export const WEAPONS: Readonly<Record<WeaponKind, Weapon>> = {
  sword: { ...ONE, strike: strike(0.18, 0.10, 0.22, 1.7, 120, 'kill'), throw: turning(14) },
  spear: { ...ONE, strike: strike(0.28, 0.08, 0.44, 1.9, 20, 'kill'), throw: point(13) },
  axe: { ...ONE, strike: strike(0.24, 0.12, 0.26, 1.8, 120, 'kill'), throw: turning(15), tearsShield: true },
  roundShield: { ...ONE, strike: strike(0.12, 0.10, 0.30, 0.95, 70, 'down'), throw: disc(13), shield: { arc: 120 * DEG, walk: 2.2 } },
  largeShield: { ...ONE, strike: strike(0.18, 0.10, 0.34, 0.95, 80, 'down'), throw: disc(9), shield: { arc: 170 * DEG, walk: 1.8 }, walk: 4.0 },
  greatsword: { ...TWO, strike: strike(0.38, 0.16, 0.42, 2.3, 200, 'kill'), throw: turning(11, 0.26), breaksBlock: true },
  halberd: { ...TWO, strike: strike(0.34, 0.12, 0.48, 2.3, 90, 'kill'), throw: turning(11, 0.26), breaksBlock: true },
  longSpear: { ...TWO, strike: strike(0.38, 0.08, 0.58, 2.3, 15, 'kill'), throw: point(12, 0.30) },
  stone: { ...ONE, strike: strike(0.16, 0.08, 0.26, 0.95, 60, 'down'), throw: { windup: 0.14, speed: 15, way: 'disc', spin: 6, effect: 'down' } },
};

export const WEAPON_KINDS = Object.keys(WEAPONS) as WeaponKind[];

/** What comes out of the boxes */
export const IN_BOXES: Readonly<Record<'blades' | 'shields' | 'heavy', readonly WeaponKind[]>> = {
  blades: ['sword', 'spear', 'axe'], shields: ['roundShield', 'largeShield'], heavy: ['greatsword', 'halberd', 'longSpear'],
};
