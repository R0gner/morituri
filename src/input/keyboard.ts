/**
 * One person at the keyboard. The places of the keys count, not what is printed on them.
 * WASD or arrows: walk. J, K: left and right hand. U, I: throw left and right. Space: roll. L: jump on.
 */
import { emptyInput, type Input } from '../sim';

const KEYS = {
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'],
  handLeft: ['KeyJ'], handRight: ['KeyK'], throwLeft: ['KeyU'], throwRight: ['KeyI'], roll: ['Space'], jump: ['KeyL'],
} as const;

const held = new Set<string>();
/** Pressed since the last question, so that a short tap between two pictures is not lost */
const tapped = new Set<string>();

export function listenToKeys(): void {
  addEventListener('keydown', (e) => { held.add(e.code); tapped.add(e.code); });
  addEventListener('keyup', (e) => { held.delete(e.code); });
  addEventListener('blur', () => { held.clear(); tapped.clear(); });
}

/** At most once for a picture: it forgets the taps */
export function readKeyboard(): Input {
  const on = (name: keyof typeof KEYS): boolean => KEYS[name].some((k) => held.has(k) || tapped.has(k));
  const x = Number(on('right')) - Number(on('left')), y = Number(on('down')) - Number(on('up')), far = Math.max(1, Math.hypot(x, y));
  const input: Input = { ...emptyInput(), moveX: x / far, moveY: y / far, hand: [on('handLeft'), on('handRight')], throw: [on('throwLeft'), on('throwRight')], roll: on('roll'), jump: on('jump') };
  tapped.clear();
  return input;
}
