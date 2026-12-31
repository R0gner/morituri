/** What there is to know about a weapon for the movements. One file for each, everything written for the right hand. */
import type { Hand, Move, Three } from '../solve';

export interface WeaponMoves {
  tilt: number;                                     // how the handle lies in the fist, see gripAt()
  /** Of a shield: the handle points up in the fist, or to the side */
  handle?: 'up' | 'across';
  /** Held while standing and walking. back: this side of the body is behind, front: it is in front (for the other hand) */
  carry: { back: Hand; front: Hand };
  second?: { below: number; elbow: Three };         // the left hand, on the same handle
  leads?: boolean;                                  // that hand is on the side in front: long weapons
  swings: number;                                   // how much the arm swings while walking: 1 like an empty one
  block: { hand: Hand; low: number };               // held up against a blow, and how much lower one stands behind it
  strikes: readonly Move[];                         // one after the other in a row
  throw: Move;
}
