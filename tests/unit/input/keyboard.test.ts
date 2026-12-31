/** Every action has its keys in every layout, and no key does two things */
import { expect, test } from 'vitest';
import { LAYOUTS, press, readKeyboard, release, WITH_MOUSE, type KeyLayout } from '../../../src/input/keyboard';

const does = (code: string, layout?: KeyLayout): string[] => {
  press(code);
  const input = readKeyboard(layout);
  release(code);
  // What is pressed in a moment is remembered for the other one at this keyboard
  for (const other of ['keys-left', 'keys-right', 'keys'] as const) readKeyboard(other);
  return Object.entries(input).filter(([, on]) => on === true).map(([what]) => what);
};
test('alone at the keyboard, with and without the mouse', () => {
  const table = { KeyJ: 'strike', KeyK: 'block', ShiftLeft: 'block', ShiftRight: 'block', KeyU: 'throw', KeyI: 'take', Space: 'roll', KeyL: 'jump', Mouse0: 'strike', Mouse2: 'block', KeyQ: 'throw', KeyE: 'take', KeyF: 'jump' };
  for (const [code, what] of Object.entries(table)) expect(does(code), code).toEqual([what]);
});
test('two at one keyboard', () => {
  const left = { KeyF: 'strike', KeyG: 'block', ShiftLeft: 'block', KeyR: 'throw', KeyT: 'take', Space: 'roll', KeyV: 'jump' }, right = { KeyK: 'strike', KeyL: 'block', ShiftRight: 'block', KeyI: 'throw', KeyO: 'take', Enter: 'roll', Comma: 'jump' };
  for (const [code, what] of Object.entries(left)) { expect(does(code, 'keys-left'), code).toEqual([what]); expect(does(code, 'keys-right'), code).toEqual([]); }
  for (const [code, what] of Object.entries(right)) { expect(does(code, 'keys-right'), code).toEqual([what]); expect(does(code, 'keys-left'), code).toEqual([]); }
});
test('no key is there twice', () => {
  for (const layout of [...Object.values(LAYOUTS), WITH_MOUSE]) { const codes = Object.values(layout).flat(); expect(new Set(codes).size).toBe(codes.length); }
});
