/** All movements by weapon */
import type { WeaponKind } from '../../../sim';
import { axe } from './axe';
import { stone } from './fists';
import { greatsword, halberd, longSpear } from './heavy';
import { largeShield, roundShield } from './shields';
import { spear } from './spear';
import { sword } from './sword';
import type { WeaponMoves } from './types';

export { EMPTY, FISTS, FISTS_UP } from './fists';
export const MOVES: Readonly<Record<WeaponKind, WeaponMoves>> = { sword, axe, spear, roundShield, largeShield, stone, greatsword, halberd, longSpear };
