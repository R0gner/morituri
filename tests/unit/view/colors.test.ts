import { Color } from 'three/webgpu';
import { expect, test } from 'vitest';
import { apart } from '../../../src/people';
import { clothOf, isDark, lightOf, rimOf } from '../../../src/view/colors';

/** What the lobby gives to people */
const LOBBY = { red: '#e20018', blue: '#2366ff', green: '#0e8441', charcoal: '#232631', purple: '#510096', magenta: '#d105ac', teal: '#005c71', bordeaux: '#822a38' };
/** The sand outside of the closing edge, as it is on the screen */
const NIGHT = '#6b2f1e';
const hex = (c: Color): string => `#${c.getHexString()}`;

test('every colour of the lobby is seen in the night outside of the edge: by itself, or by a light rim around it', () => {
  for (const [name, color] of Object.entries(LOBBY)) {
    const mine = new Color(color), rim = rimOf(mine);
    expect(!!rim, name).toBe(isDark(mine));
    const drawn = rim ? hex(new Color(Math.min(1, rim.r), Math.min(1, rim.g), Math.min(1, rim.b))) : color;
    expect(apart(drawn, NIGHT), name).toBeGreaterThan(0.17);
    // The rim is something else than what it goes around
    if (rim) expect(lightOf(rim) - lightOf(mine), name).toBeGreaterThan(0.35);
  }
  expect(Object.entries(LOBBY).filter(([, c]) => isDark(new Color(c))).map(([name]) => name)).toEqual(['charcoal', 'purple', 'teal', 'bordeaux']);
});

test('only a dark red is another colour on the cloth, farther from red, and the colour of the person stays as it is', () => {
  for (const [name, color] of Object.entries(LOBBY)) {
    const mine = new Color(color), cloth = hex(clothOf(mine));
    expect(hex(mine), name).toBe(color);
    if (name !== 'bordeaux') { expect(cloth, name).toBe(color); continue; }
    expect(apart(cloth, LOBBY.red)).toBeGreaterThan(apart(color, LOBBY.red) + 0.03);
    expect(apart(cloth, LOBBY.charcoal)).toBeGreaterThan(0.1);
  }
});
