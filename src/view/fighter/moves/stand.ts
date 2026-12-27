/** How somebody stands ready. Movements begin and end here. */
import { free, type Move, type Steps, type Three } from '../solve';

/** The left foot in front, the weapon behind. [place of the hip, its turn], turn of the chest against it */
export const HIP: readonly [Three, Three] = [[0.02, -0.04, 0.835], [-28, 5, 0]];
export const CHEST: Three = [-6, 13, 0];
/** The other way around: for long weapons, whose first hand is in front */
export const HIP2: readonly [Three, Three] = [[-0.02, -0.04, 0.835], [28, 5, 0]];
export const CHEST2: Three = [6, 13, 0];
/** The empty left hand */
export const OFF = free([-0.28, 0.38, 1.14], [-0.8, -0.35, -0.6], 20);

/**
 * A step forward into the blow: the front foot is lifted, lands so far in front and goes back at `back`. The heel of the other one
 * comes up, and it follows a little. first: which foot is in front.
 */
export function lunge(lift: number, land: number, far: number, back: number, { follow = -0.02, turn = -14, first = 0 as 0 | 1 } = {}): Move['feet'] {
  const s = first ? -1 : 1, front: Steps = {
    steps: [[0, lift, [-0.15 * s, 0.24]], [land, back, [-0.16 * s, far]], [back + 0.24, 9, [-0.15 * s, 0.24]]], lift: 0.07, yaw: [[0, 4 * s], [land, 10 * s], [back, 10 * s], [back + 0.24, 4 * s]],
    heel: [[0, 0], [lift, 14], [lift + (land - lift) * 0.4, 20], [land - 0.02, -14], [land + 0.04, 0], [back, 0], [back + 0.08, 24], [back + 0.24, 0]],
  }, behind: Steps = {
    steps: [[0, land + 0.02, [0.17 * s, -0.2]], [land + 0.2, back + 0.02, [0.17 * s, follow]], [back + 0.28, 9, [0.17 * s, -0.2]]], lift: [0.012, 0.03], yaw: [[0, -48 * s], [lift, -54 * s], [land + 0.06, turn * s], [back, turn * s], [back + 0.28, -48 * s]],
    heel: [[0, 0], [lift + 0.03, 0], [land, 36], [land + 0.12, 56], [back, 52], [back + 0.28, 0]],
  };
  return first ? [behind, front] : [front, behind];
}
