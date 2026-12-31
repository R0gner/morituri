import { expect, test } from 'vitest';
import type { PadKind } from '../../../src/input/controller';
import { PadWatch } from '../../../src/input/menu';

const pad = (...pressed: number[]) => ({ connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: Number(pressed.includes(i)) })) });
/** What one button says, and whether it can be held to begin */
const says = (kind: PadKind, button: number): string => { const w = new PadWatch(); w.next(pad(), kind, 0.1); const [what] = w.next(pad(button), kind, 0.1); return `${what}${w.ok ? ', held' : ''}`; };

test('the lower button says yes and the left one goes back on every controller, the right one does what people are used to', () => {
  // Lower, right, left, upper, Start
  const all = (kind: PadKind): string[] => [0, 1, 2, 3, 9].map((b) => says(kind, b));
  expect(all('nintendo')).toEqual(['ok, held', 'ok, held', 'back', 'person', 'pause']);
  for (const kind of ['xbox', 'pad'] as const) expect(all(kind)).toEqual(['ok, held', 'back', 'back', 'person', 'pause']);
});
test('a phone has "OK", "Back" and "Menu", and what it calls "Pick up" goes nowhere', () => {
  expect([0, 1, 9, 2].map((b) => says('phone', b))).toEqual(['ok, held', 'back', 'pause', 'other']);
});
