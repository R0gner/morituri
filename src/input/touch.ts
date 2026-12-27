/** What the fingers do. The buttons on the screen (src/ui/touch.ts) write into it. */
import { emptyInput, type Input } from '../sim';

export const fingers: Input = emptyInput();
export const letGo = (): void => { Object.assign(fingers, emptyInput()); };
export const readFingers = (): Input => ({ ...fingers, hand: [...fingers.hand], throw: [...fingers.throw] });
