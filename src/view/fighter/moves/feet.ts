/** Short ways to write feet down */
import type { Air, Steps } from '../solve';

/** A foot that stands there all the time. For the time in the air it does not matter. */
export const stands = (right: number, forward: number, yaw = 0, heel = 0): Steps => ({ steps: [[0, 9, [right, forward]]], yaw: [[0, yaw]], heel: [[0, heel]] });
/** In the air or lying from the first time to the last */
export const air = (much: Air['much'], ...places: Air['places']): Air => ({ much, places });
