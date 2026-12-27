/** Names in the colour of their person can be read: at least 3 to 1 against the shadow around them. */
import { expect, test } from 'vitest';
import { COLORS } from '../../../src/people';
import { inColor, lightness } from '../../../src/ui/dom';

/** Those of the lobby, ours, and the darkest one of a bot */
const ALL = ['#e20018', '#2366ff', '#0e8441', '#232631', '#510096', '#d105ac', '#005c71', '#822a38', ...COLORS, '#26262e'];
/** As in ui.css */
const LIGHT = '#fff0d0', BLACK = '#000000';

test.each(ALL)('%s', (color) => {
  const classes = new Set<string>(), style = { color: '' };
  inColor({ style, classList: { toggle: (name: string, on: boolean) => { if (on) classes.add(name); } } } as unknown as HTMLElement, color);
  const [a, b] = [lightness(color), lightness(classes.has('dark') ? LIGHT : BLACK)];
  expect(style.color).toBe(color);
  expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThan(3);
});
