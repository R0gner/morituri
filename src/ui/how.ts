/** How to play: one picture with the buttons of the device that is used. */
import { t } from '../i18n';
import type { DeviceKind } from '../input';
import { make, svg } from './dom';
import { glyph, type Action } from './glyph';
import { plate, type Screen } from './menu';

const LEFT = ['handLeft', 'throwLeft', 'move', 'pause'] as const, RIGHT = ['handRight', 'throwRight', 'names', 'jump', 'roll', 'look', 'block'] as const;
/** Where the lines from the words end on the controller */
const SPOTS: Readonly<Record<(typeof LEFT)[number] | (typeof RIGHT)[number], readonly [number, number]>> = {
  throwLeft: [108, 72], handLeft: [112, 40], move: [112, 116], pause: [222, 104], throwRight: [292, 72], handRight: [288, 40], look: [240, 152], block: [240, 164], names: [291, 96], jump: [270, 116], roll: [291, 136],
};
const HIGH = 260;

/** Seen from the front, a little from above, so that the triggers can be seen */
function drawing(): string {
  const line = (list: readonly (keyof typeof SPOTS)[], x: number): string => list.map((a, i) => {
    const y = ((i + 0.5) / list.length) * HIGH, [tx, ty] = SPOTS[a], bend = x === 0 ? 38 : 362;
    return `<path d="M${x} ${y}H${bend}L${tx} ${ty}"/>`;
  }).join('');
  const dot = (x: number, y: number, r: number, lit: boolean): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${lit ? '#ffd98a' : '#5a3b1d'}" stroke="#1c0f05" stroke-width="2"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 ${HIGH}">
<g fill="#d39a48" stroke="#1c0f05" stroke-width="2"><path d="M86 56q2-30 28-30h20v30zM314 56q-2-30-28-30h-20v30z"/></g>
<g fill="#ffd98a" stroke="#1c0f05" stroke-width="2"><path d="M80 82q4-20 28-20h34v20zM320 82q-4-20-28-20h-34v20z"/></g>
<path d="M104 80h192c32 0 42 26 50 74 8 44 4 72-18 72-20 0-28-34-50-42H122c-22 8-30 42-50 42-22 0-26-28-18-72 8-48 18-74 50-74z" fill="#3b2411" stroke="#b9853f" stroke-width="4"/>
${dot(112, 116, 20, true)}<circle cx="112" cy="116" r="11" fill="#8a5a22"/>${dot(240, 158, 20, true)}<circle cx="240" cy="158" r="11" fill="#8a5a22"/>
${dot(291, 96, 9, true)}${dot(312, 116, 9, true)}${dot(270, 116, 9, true)}${dot(291, 136, 9, true)}${dot(222, 104, 6, true)}${dot(178, 104, 6, false)}
<path d="M152 140h14v12h12v14h-12v12h-14v-12h-12v-14h12z" fill="#5a3b1d" stroke="#1c0f05" stroke-width="2"/>
<g fill="none" stroke="#ffe9bd" stroke-width="2" stroke-opacity=".8">${line(LEFT, 0)}${line(RIGHT, 400)}</g></svg>`;
}

export function howScreen(kind: DeviceKind, close: () => void): Screen {
  const words = t().ui.how, pad = kind === 'pad' || kind === 'nintendo';
  const name: Record<string, string> = { ...words, pause: t().ui.pause.title };
  const small: Partial<Record<Action, string>> = { handLeft: words.hand, handRight: words.hand, jump: words.jumpOn, block: words.blockWith };
  const item = (a: Action): HTMLElement | null => {
    const sign = glyph(kind, a);
    // What a device does not have is not explained
    if (!sign.childElementCount) return null;
    // The buttons of a phone say it themselves
    const said = kind === 'phone' && a !== 'move' && a !== 'jump' && a !== 'block';
    return make('div.item', {}, sign, make('div', {}, said ? null : make('span', {}, name[a] ?? ''), small[a] ? make('small', {}, small[a]) : null));
  };
  const done = plate('done', words.close, close);
  return {
    first: done, back: close,
    element: make('section.how', {},
      make('h2', {}, words.title),
      make(pad ? 'div.buttons.pad' : 'div.buttons', {}, make('div.side.left', {}, ...LEFT.map(item)), pad ? svg(drawing(), 'controller') : null, make('div.side.right', {}, ...RIGHT.map(item))),
      make('p.facts', {}, make('span', {}, words.one), make('span', {}, words.edge), make('span', {}, words.dead), kind === 'keys' && !matchMedia('(pointer: coarse)').matches ? make('span', {}, words.mouse) : null, kind === 'mouse' ? make('span', {}, glyph('keys', 'handLeft'), ' ', glyph('keys', 'handRight'), ` ${words.keys}`) : null),
      done),
  };
}
