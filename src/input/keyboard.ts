/**
 * One or two people at the keyboard. The places of the keys count, not what is printed on them.
 * Alone: WASD or arrows walk, J and K are the hands, U and I throw, space rolls, L jumps on.
 * Two: the left one has WASD, F G, R T, space, V. The right one has the arrows, K L, I O, Enter or right shift, comma.
 */
import { emptyInput, type Input } from '../sim';

const PARTS = ['left', 'right', 'up', 'down', 'handLeft', 'handRight', 'throwLeft', 'throwRight', 'roll', 'jump'] as const;
type KeyPart = (typeof PARTS)[number];
export type KeyLayout = 'keys' | 'keys-left' | 'keys-right';
export const LAYOUTS: Readonly<Record<KeyLayout, Readonly<Record<KeyPart, readonly string[]>>>> = {
  keys: {
    left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'],
    handLeft: ['KeyJ'], handRight: ['KeyK'], throwLeft: ['KeyU'], throwRight: ['KeyI'], roll: ['Space'], jump: ['KeyL'],
  },
  'keys-left': {
    left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
    handLeft: ['KeyF'], handRight: ['KeyG'], throwLeft: ['KeyR'], throwRight: ['KeyT'], roll: ['Space'], jump: ['KeyV'],
  },
  'keys-right': {
    left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
    handLeft: ['KeyK'], handRight: ['KeyL'], throwLeft: ['KeyI'], throwRight: ['KeyO'], roll: ['Enter', 'ShiftRight'], jump: ['Comma'],
  },
};
export const isLayout = (device: string): device is KeyLayout => device in LAYOUTS;

const held = new Set<string>();
/** Pressed since the last question, so that a short tap between two pictures is not lost */
const tapped = new Set<string>();
/** Held since before the fight went on: they count again after they were let go */
const old = new Set<string>();

export function listenToKeys(): void {
  addEventListener('keydown', (e) => { if (e.repeat) return; held.add(e.code); tapped.add(e.code); });
  addEventListener('keyup', (e) => { held.delete(e.code); old.delete(e.code); });
  addEventListener('blur', () => { held.clear(); tapped.clear(); old.clear(); });
}
export const keysHeld = (): boolean => held.size > 0;
export const keyHeld = (...codes: string[]): boolean => codes.some((c) => held.has(c));
export function hushKeys(): void {
  tapped.clear();
  for (const k of held) old.add(k);
}

/** At most once for a picture: it forgets the taps of this layout */
export function readKeyboard(layout: KeyLayout = 'keys'): Input {
  const keys = LAYOUTS[layout], on = (name: KeyPart): boolean => keys[name].some((k) => tapped.has(k) || (held.has(k) && !old.has(k)));
  const x = Number(on('right')) - Number(on('left')), y = Number(on('down')) - Number(on('up')), far = Math.max(1, Math.hypot(x, y));
  const input: Input = { ...emptyInput(), moveX: x / far, moveY: y / far, hand: [on('handLeft'), on('handRight')], throw: [on('throwLeft'), on('throwRight')], roll: on('roll'), jump: on('jump') };
  for (const part of PARTS) for (const k of keys[part]) tapped.delete(k);
  return input;
}
