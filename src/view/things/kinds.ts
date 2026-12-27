/** How large every thing is and how it lies, from the scripts in art/weapons/. A simple shape for as long as its model is not there. */
import { BoxGeometry, CylinderGeometry, IcosahedronGeometry } from 'three/webgpu';
import type { WeaponKind } from '../../sim';
import { modelOf, shape, type Model, type Slot } from '../models';

const DEG = Math.PI / 180;

export interface Shape {
  /** From the grip to the point and to the other end */
  tip: number; pommel: number;
  /** Where it turns while it flies: metres from the grip. Half and half for what kills with its blade only, so that one sees which half comes. */
  pivot: number;
  /** Where the bright part begins and how far it goes out to the side, for its trail */
  blade: number; wide: number;
  /** On the sand: how high its middle is, how far the point goes down, how far the edge does */
  lift: number; pitch: number; roll: number;
}
/** The point of a spear is so far in front of its place in the rules: it goes into a wall and into a body */
export const AHEAD = 0.32;

const long = (tip: number, pommel: number, blade: number, wide: number, lift: number, pitch: number, roll: number): Shape =>
  ({ tip, pommel, pivot: (tip + pommel) / 2, blade, wide, lift, pitch: pitch * DEG, roll: roll * DEG });
const pointed = (...of: Parameters<typeof long>): Shape => ({ ...long(...of), pivot: of[0] - AHEAD });
const round = (half: number, lift: number, pitch: number, roll: number): Shape => ({ ...long(half, -half, 0, half, lift, pitch, roll), pivot: 0 });

export const SHAPES: Readonly<Record<WeaponKind, Shape>> = {
  sword: long(0.69, -0.16, 0.12, 0.05, 0.036, 4, 6),
  spear: pointed(0.98, -0.62, 0.62, 0.066, 0.03, 1.8, 8),
  axe: long(0.52, -0.22, 0.22, 0.25, 0.034, 4, 11),
  roundShield: round(0.375, 0.052, 5, 4),
  largeShield: round(0.53, 0.118, 3, 5),
  greatsword: long(1.12, -0.418, 0.2, 0.046, 0.036, 2.2, 5),
  halberd: long(1.6, -1.015, 0.7, 0.34, 0.036, 1.2, 9),
  longSpear: pointed(1.7, -0.9, 1.26, 0.04, 0.034, 1, 8),
  stone: round(0.12, 0.075, 0, 0),
};
export const isShield = (kind: WeaponKind): boolean => kind === 'roundShield' || kind === 'largeShield';

function simple(kind: WeaponKind): () => Model {
  const { tip, pommel, blade } = SHAPES[kind];
  if (kind === 'stone') return () => shape([new IcosahedronGeometry(0.11, 1), 'stone']);
  if (kind === 'roundShield') return () => shape([new CylinderGeometry(0.35, 0.36, 0.06, 24).rotateX(-Math.PI / 2).translate(0, 0, -0.08), 'team'], [new CylinderGeometry(0.1, 0.1, 0.1, 12).rotateX(Math.PI / 2).translate(0, 0, -0.09), 'bronze']);
  if (kind === 'largeShield') return () => shape([new BoxGeometry(0.6, 1.04, 0.06).translate(0, 0, -0.05), 'team'], [new BoxGeometry(0.2, 0.2, 0.1).translate(0, 0, -0.08), 'bronze']);
  const side = kind === 'axe' || kind === 'halberd' ? 0.12 : 0;
  return () => shape([new CylinderGeometry(0.026, 0.026, blade - pommel, 8).translate(0, (blade + pommel) / 2, 0), 'wood'],
    [new BoxGeometry(side ? 0.24 : 0.09, side ? 0.2 : tip - blade, 0.024).translate(side, side ? tip - 0.15 : (tip + blade) / 2, 0), 'iron']);
}
/** For the pen: pen.draw(slotOf('sword'), matrix, colour) */
export const slotOf = (kind: WeaponKind): Slot => modelOf(kind, simple(kind));
