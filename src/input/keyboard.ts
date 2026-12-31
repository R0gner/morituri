/**
 * One or two people at the keyboard. The places of the keys count, not what is printed on them.
 * Alone: WASD or arrows walk, J strikes, K or Shift blocks, U throws, I picks up, space rolls, L jumps on.
 * With the mouse (mouse.ts): WASD, its left button strikes, its right one or Shift blocks, Q throws, E picks up, F jumps on. These keys always work, there is nothing to switch.
 * Two, in the same order: the left one has WASD, F, G or left Shift, R, T, space, V. The right one has the arrows, K, L or right Shift, I, O, Enter, comma.
 */
import { emptyInput, type Input } from '../sim';

const PARTS = ['left', 'right', 'up', 'down', 'strike', 'block', 'throw', 'take', 'roll', 'jump'] as const;
type KeyPart = (typeof PARTS)[number];
export type KeyLayout = 'keys' | 'keys-left' | 'keys-right';
type Layout = Readonly<Record<KeyPart, readonly string[]>>;
export const LAYOUTS: Readonly<Record<KeyLayout, Layout>> = {
  keys: {
    left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'],
    strike: ['KeyJ'], block: ['KeyK', 'ShiftLeft', 'ShiftRight'], throw: ['KeyU'], take: ['KeyI'], roll: ['Space'], jump: ['KeyL'],
  },
  'keys-left': {
    left: ['KeyA'], right: ['KeyD'], up: ['KeyW'], down: ['KeyS'],
    strike: ['KeyF'], block: ['KeyG', 'ShiftLeft'], throw: ['KeyR'], take: ['KeyT'], roll: ['Space'], jump: ['KeyV'],
  },
  'keys-right': {
    left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'],
    strike: ['KeyK'], block: ['KeyL', 'ShiftRight'], throw: ['KeyI'], take: ['KeyO'], roll: ['Enter'], jump: ['Comma'],
  },
};
/** All of it can be reached while the left hand is on WASD */
export const WITH_MOUSE: Layout = { ...LAYOUTS.keys, strike: ['Mouse0'], block: ['Mouse2', 'ShiftLeft', 'ShiftRight'], throw: ['KeyQ'], take: ['KeyE'], jump: ['KeyF'] };
export const isLayout = (device: string): device is KeyLayout => device in LAYOUTS;

const held = new Set<string>();
/** Pressed since the last question, so that a short tap between two pictures is not lost */
const tapped = new Set<string>();
/** Held since before the fight went on: they count again after they were let go */
const old = new Set<string>();

export const press = (code: string): void => { held.add(code); tapped.add(code); };
export const release = (code: string): void => { held.delete(code); old.delete(code); };
export function listenToKeys(): void {
  addEventListener('keydown', (e) => { if (!e.repeat) press(e.code); });
  addEventListener('keyup', (e) => release(e.code));
  addEventListener('blur', () => { held.clear(); tapped.clear(); old.clear(); });
}
export const keysHeld = (): boolean => held.size > 0;
export const keyHeld = (...codes: string[]): boolean => codes.some((c) => held.has(c));
export function hushKeys(): void {
  tapped.clear();
  for (const k of held) old.add(k);
}

/** At most once for a picture: it forgets the taps of this layout */
export function readKeyboard(layout: KeyLayout = 'keys', without: readonly string[] = []): Input {
  const codes = (name: KeyPart): readonly string[] => (layout === 'keys' ? [...LAYOUTS.keys[name], ...WITH_MOUSE[name]] : LAYOUTS[layout][name]).filter((k) => !without.includes(k));
  const on = (name: KeyPart): boolean => codes(name).some((k) => tapped.has(k) || (held.has(k) && !old.has(k)));
  const x = Number(on('right')) - Number(on('left')), y = Number(on('down')) - Number(on('up')), far = Math.max(1, Math.hypot(x, y));
  const input: Input = { ...emptyInput(), moveX: x / far, moveY: y / far, strike: on('strike'), block: on('block'), throw: on('throw'), take: on('take'), roll: on('roll'), jump: on('jump') };
  for (const part of PARTS) for (const k of codes(part)) tapped.delete(k);
  return input;
}
