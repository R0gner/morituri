/** Who aims with the mouse, and who does not any more */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { Devices } from '../../../src/input';
import { Mouse } from '../../../src/input/mouse';

const LEFT = 1, RIGHT = 2;
let down: Set<string>, mouse: Mouse;
beforeEach(() => {
  down = new Set();
  mouse = new Mouse((c) => down.add(c), (c) => down.delete(c));
  mouse.play(true);
});

describe('from the keys to the mouse', () => {
  test('moving it on purpose is enough', () => {
    mouse.tell(100, 100, 0, 0);
    mouse.tell(130, 100, 0, 0.1);
    expect(mouse.on).toBe(false);
    mouse.tell(145, 100, 0, 0.2);
    expect(mouse.on).toBe(true);
  });
  test('a bump is not, nor many small ones', () => {
    for (let i = 0; i < 50; i++) mouse.tell(100 + i * 10, 100, 0, i * 0.4);
    expect(mouse.on).toBe(false);
    for (let i = 0; i < 50; i++) mouse.tell(500 + (i % 2) * 10, 100, 0, 30 + i * 0.01);
    expect(mouse.on).toBe(false);
  });
  test('coming back into the frame somewhere else is no movement', () => {
    mouse.tell(0, 100, 0, 0);
    mouse.left();
    mouse.tell(900, 100, 0, 0.1);
    expect(mouse.on).toBe(false);
  });
  test('what happened in the menu does not count, neither does a button still held from there', () => {
    mouse.play(false);
    mouse.tell(100, 100, 0, 0);
    mouse.tell(800, 100, LEFT, 0.1);
    mouse.play(true);
    mouse.tell(801, 100, LEFT, 0.2);
    expect(mouse.on).toBe(false);
    expect(down.size).toBe(0);
  });
});

describe('back to the keys', () => {
  test('a hand of the keyboard is enough, walking and jumping on is not', () => {
    mouse.tell(100, 100, LEFT, 0);
    for (const code of ['KeyW', 'ArrowLeft', 'Space', 'KeyL', 'KeyQ']) mouse.key(code, 1);
    expect(mouse.on).toBe(true);
    mouse.key('KeyJ', 2);
    expect(mouse.on).toBe(false);
    expect(down.size).toBe(0);
  });
  test('after that a touchpad that is brushed or tapped takes nothing away, a click a moment later does', () => {
    mouse.key('KeyK', 0);
    for (let i = 0; i < 50; i++) mouse.tell(i * 30, 100, 0, i * 0.02);
    mouse.tell(1500, 100, LEFT, 1);
    mouse.tell(1500, 100, 0, 1.1);
    expect(mouse.on).toBe(false);
    expect(down.size).toBe(0);
    mouse.tell(1500, 100, LEFT, 3);
    expect(mouse.on).toBe(true);
    expect([...down]).toEqual(['Mouse0']);
  });
});

describe('its buttons', () => {
  test('both at once, each for itself', () => {
    mouse.tell(0, 0, LEFT, 0);
    mouse.tell(0, 0, LEFT | RIGHT, 0.1);
    expect([...down]).toEqual(['Mouse0', 'Mouse2']);
    mouse.tell(0, 0, RIGHT, 0.2);
    expect([...down]).toEqual(['Mouse2']);
  });
  test('let go outside of the window: over as soon as it is back', () => {
    mouse.tell(0, 0, RIGHT, 0);
    mouse.tell(50, 0, 0, 5);
    expect(down.size).toBe(0);
  });
  test('a menu lets go of them, a button of the page keeps the press for itself', () => {
    mouse.tell(0, 0, LEFT, 0);
    mouse.play(false);
    expect(down.size).toBe(0);
    mouse.play(true);
    mouse.tell(0, 0, 0, 1);
    mouse.tell(0, 0, LEFT, 2, true);
    expect(down.size).toBe(0);
  });
});

test('at the keyboard: the keys walk, the pointer says where to look, the buttons are the hands', () => {
  const heard = new Map<string, ((e: object) => void)[]>(), tell = (type: string, e: object): void => { for (const f of heard.get(type) ?? []) f({ preventDefault() {}, ...e }); };
  vi.stubGlobal('addEventListener', (type: string, f: (e: object) => void) => heard.set(type, [...(heard.get(type) ?? []), f]));
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  vi.stubGlobal('Element', class {});
  vi.stubGlobal('focus', () => undefined);
  try {
    const devices = new Devices(null), pointer = (type: string, x: number, buttons: number, pointerType = 'mouse'): void => tell(type, { pointerType, clientX: x, clientY: 5, buttons, target: null });
    devices.aims = ({ x }) => ({ lookX: Math.sign(x), lookY: 0, mark: null });
    expect(devices.pointing(true)).toBe(false);
    pointer('pointerdown', 7, LEFT, 'touch');
    expect(devices.kind('keys')).toBe('keys');
    tell('keydown', { code: 'KeyA' });
    pointer('pointerdown', 7, LEFT);
    pointer('pointerup', 7, 0);
    expect(devices.kind('keys')).toBe('mouse');
    // Down and up between two pictures is a press all the same
    expect(devices.read('keys')).toMatchObject({ moveX: -1, lookX: 1, strike: true, block: false, throw: false });
    tell('keydown', { code: 'KeyE' });
    tell('keydown', { code: 'KeyF' });
    pointer('pointerdown', 7, RIGHT);
    expect(devices.read('keys')).toMatchObject({ strike: false, block: true, take: true, jump: true });
    // Two at one keyboard have nothing of it
    expect(devices.read('keys-right')).toMatchObject({ lookX: 0, strike: false, block: false });
    devices.aims = () => ({ lookX: 0, lookY: 0, mark: { x: 0, y: 1 } });
    expect(devices.read('keys')).toMatchObject({ moveX: -1, moveY: 0 });
    tell('keyup', { code: 'KeyA' });
    expect(devices.read('keys')).toMatchObject({ moveX: 0, moveY: 1 });
    tell('blur', {});
    expect(devices.read('keys')).toMatchObject({ strike: false, block: false });
    tell('keydown', { code: 'KeyJ' });
    expect(devices.kind('keys')).toBe('keys');
    expect(devices.read('keys')).toMatchObject({ lookX: 0, moveY: 0, strike: true });
  } finally { vi.unstubAllGlobals(); }
});
