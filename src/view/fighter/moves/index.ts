/** All movements by weapon */
import type { WeaponKind } from '../../../sim';
import { free, hold, type Hand } from '../solve';
import { sword } from './sword';
import type { WeaponMoves } from './types';

/** Nothing in the hand: fists up */
export const EMPTY: { back: Hand; front: Hand } = {
  back: free([0.24, 0.3, 1.28], [0.7, -0.4, -0.7], 25, 0),
  front: free([0.17, 0.44, 1.3], [0.75, -0.2, -0.7], 25, 0),
};
const low = hold([0.33, 0.26, 1.04], [-0.16, 0.62, 0.76], [-0.1, 0.76, -0.62], [0.7, -0.5, -0.6]);

export const MOVES: Readonly<Record<WeaponKind, WeaponMoves>> = {
  sword,
  axe: { tilt: 25, swings: 0.3, carry: { back: hold([0.36, 0.2, 1.02], [-0.3, 0.55, 0.78], [0, 0.8, -0.6], [0.7, -0.5, -0.6]), front: low }, strikes: sword.strikes },
  spear: { tilt: 8, swings: 0.2, carry: { back: hold([0.34, 0.04, 1.12], [-0.08, 0.97, 0.16], [0, 0.1, -1], [0.6, -0.8, -0.2], { bend: 74 }), front: hold([0.3, 0.2, 1.1], [-0.08, 0.97, 0.16], [0, 0.1, -1], [0.7, -0.7, -0.2], { bend: 74 }) }, strikes: sword.strikes },
  roundShield: {
    tilt: 0, swings: 0.15, handle: 'up', carry: { back: hold([0.42, 0.18, 1.08], [-0.25, 0.2, 0.95], [0.75, 0.62, 0.3], [0.7, -0.7, -0.4]), front: hold([0.3, 0.36, 1.16], [-0.1, -0.35, 0.93], [0.45, 0.85, 0.38], [0.8, -0.5, -0.5]) },
    raise: { front: hold([0.1, 0.52, 1.28], [0, -0.5, 0.87], [0.1, 0.86, 0.5], [0.85, -0.2, -0.6]), low: 0.07 }, strikes: sword.strikes,
  },
  largeShield: {
    tilt: 0, swings: 0.08, handle: 'across', carry: { back: hold([0.4, 0.2, 0.98], [-0.6, 0.75, 0], [0.75, 0.62, 0.1], [0.7, -0.6, -0.4]), front: hold([0.27, 0.38, 1.0], [-0.85, 0.5, 0], [0.5, 0.85, 0.12], [0.8, -0.4, -0.5]) },
    raise: { front: hold([0.05, 0.5, 1.02], [-1, 0.06, 0], [0.06, 1, 0.14], [0.85, -0.3, -0.5]), low: 0.11 }, strikes: sword.strikes,
  },
  stone: { tilt: 0, swings: 0.5, carry: { back: hold([0.3, 0.22, 1.24], [-0.5, 0.3, 0.8], [0, 0.9, 0.4], [0.7, -0.5, -0.6]), front: hold([0.24, 0.34, 1.2], [-0.5, 0.3, 0.8], [0, 0.9, 0.4], [0.7, -0.5, -0.6]) }, strikes: sword.strikes },
  greatsword: { tilt: 20, swings: 0.05, second: { below: 0.21, elbow: [-0.8, 0.1, -0.7] }, carry: { back: hold([0.2, 0.3, 1.16], [0.38, -0.25, 0.9], [-0.1, 0.92, 0.35], [0.9, -0.3, -0.5]), front: low }, strikes: sword.strikes },
  halberd: { tilt: 8, swings: 0.05, second: { below: 0.56, elbow: [-0.8, -0.3, -0.5] }, carry: { back: hold([0.18, 0.42, 1.12], [-0.12, 0.82, 0.55], [0.1, 0.5, -0.8], [0.8, -0.3, -0.6], { bend: 74 }), front: low }, strikes: sword.strikes },
  longSpear: { tilt: 8, swings: 0.05, second: { below: 0.55, elbow: [-0.7, -0.6, -0.4] }, carry: { back: hold([0.16, 0.5, 1.1], [-0.1, 0.97, 0.2], [0.1, 0.2, -1], [0.8, -0.3, -0.6], { bend: 74 }), front: low }, strikes: sword.strikes },
};
