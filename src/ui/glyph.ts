/** Buttons as pictures, by their place: the letters differ between controllers, the places do not. In menus the letter stands next to it. Keys with what is printed on them. */
import { t } from '../i18n';
import { isPad, LAYOUTS, WITH_MOUSE, type DeviceKind, type KeyLayout } from '../input';
import { icon, make, svg } from './dom';

export type Action = 'ok' | 'back' | 'pause' | 'person' | 'move' | 'look' | 'strike' | 'block' | 'throw' | 'take' | 'roll' | 'jump' | 'names' | 'any';

const picture = (box: string, inside: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${inside}</svg>`;
const part = (on: boolean): string => (on ? 'fill="#ffd98a" stroke="#ffd98a"' : 'fill="none" stroke="#e9d3a6" stroke-opacity=".65"');

/** The four buttons on the right, one of them lit. null: whichever. */
const DIAMOND = { down: [24, 38], right: [38, 24], left: [10, 24], up: [24, 10] } as const;
const diamond = (lit: keyof typeof DIAMOND | null): string => picture('0 0 48 48', Object.entries(DIAMOND).map(([k, [x, y]]) => `<circle cx="${x}" cy="${y}" r="${k === lit || !lit ? 8.5 : 6}" stroke-width="2.5" ${part(k === lit || !lit)}/>`).join(''));
/** A controller from behind: the triggers above, the shoulders below them */
const BACK = {
  block: 'M4 23V13q0-8 8-8h11v18z', strike: 'M53 23V5h11q8 0 8 8v10z',
  other: 'M3 41v-6q0-5 5-5h17v11z', throw: 'M51 41V30h17q5 0 5 5v6z',
} as const;
const behind = (lit: keyof typeof BACK): string => picture('0 0 76 48', Object.entries(BACK).map(([k, d]) => `<path d="${d}" stroke-width="2.5" stroke-linejoin="round" ${part(k === lit)}/>`).join(''));
const stick = (right: boolean): string => picture('0 0 76 48', `<circle cx="20" cy="24" r="15" stroke-width="2.5" ${part(!right)}/><circle cx="56" cy="24" r="15" stroke-width="2.5" ${part(right)}/><circle cx="${right ? 56 : 20}" cy="24" r="7" fill="#6d4418"/>`);
const LEFT_STICK = stick(false).replace('0 0 76 48', '0 0 38 48');
const MENU = picture('0 0 48 48', `<rect x="5" y="15" width="38" height="18" rx="9" stroke-width="2.5" ${part(false)}/><circle cx="33" cy="24" r="6" stroke-width="2" ${part(true)}/>`);
const ARROWS = picture('0 0 76 48', [[27, 1, 'M38 8l5 7H33z'], [2, 25, 'M9 36l7-5v10z'], [27, 25, 'M38 41l5-7H33z'], [52, 25, 'M67 36l-7-5v10z']].map(([x, y, d]) => `<rect x="${x}" y="${y}" width="22" height="21" rx="4" stroke-width="2.5" ${part(false)}/><path d="${d}" fill="#ffd98a"/>`).join(''));

/** A mouse from above, one of its buttons lit. Or all of it, as a sign for aiming with it. */
const mouse = (lit: 'left' | 'right' | null): string => picture('0 0 48 48', `<rect x="11" y="4" width="26" height="40" rx="13" stroke-width="2.5" ${part(false)}/><path d="M24 4v16M11 20h26" stroke-width="2.5" ${part(false)}/>`
  + (lit ? `<path d="${lit === 'left' ? 'M22 6v12H13v-1Q13 7 22 6z' : 'M26 6v12h9v-1Q35 7 26 6z'}" stroke-width="1.5" stroke-linejoin="round" ${part(true)}/>` : `<circle cx="24" cy="31" r="5" stroke-width="2.5" ${part(false)}/><path d="M24 23v4M24 35v4M16 31h4M28 31h4" stroke-width="2.5" ${part(true)}/>`));

const pad = (action: Action): string | null => {
  switch (action) {
    case 'any': return diamond(null);
    case 'person': case 'names': return diamond('up');
    case 'back': case 'take': return diamond('left');
    case 'jump': return diamond('right');
    case 'ok': case 'roll': return diamond('down');
    case 'pause': return MENU;
    case 'move': return stick(false);
    case 'look': return stick(true);
    default: return behind(action);
  }
};

/** What is printed on the buttons of the menus. Not known, or not a letter: the place alone. */
const LETTERS: Partial<Record<DeviceKind, Partial<Record<Action, string>>>> = { nintendo: { ok: 'B', back: 'Y', person: 'X' }, xbox: { ok: 'A', back: 'X', person: 'Y' } };

const MENU_KEYS: Partial<Record<Action, string>> = { ok: 'Enter', back: 'Escape', pause: 'Escape', person: 'KeyN' };
/** What is printed on the keys here, where the browser says so */
let printed: ReadonlyMap<string, string> = new Map();
const keyboard = (navigator as { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } }).keyboard;
void keyboard?.getLayoutMap?.().then((map) => { printed = map; }, () => undefined);
const nameOf = (code: string): string => t().ui.keys[code] ?? (printed.get(code) ?? code.replace(/^Key/, '')).toUpperCase();
const key = (text: string): HTMLElement => make('kbd', {}, text);

function keys(action: Action, layout: KeyLayout | 'mouse'): HTMLElement[] {
  const of = layout === 'mouse' ? WITH_MOUSE : LAYOUTS[layout];
  if (layout === 'mouse') switch (action) {
    case 'strike': return [svg(mouse('left'))];
    case 'block': return [svg(mouse('right'))];
    case 'look': return [svg(mouse(null))];
    default:
  }
  switch (action) {
    case 'move': return layout === 'keys-right' ? [svg(ARROWS, 'wide')] : [key(['up', 'left', 'down', 'right'].map((k) => nameOf(of[k as 'up'][0]!)).join(''))];
    case 'look': return [];
    case 'names': return [key('Tab')];
    case 'any': return [key(nameOf('Space')), key(nameOf('Enter'))];
    case 'ok': case 'back': case 'pause': case 'person': return [key(nameOf(MENU_KEYS[action]!))];
    default: return [key(nameOf(of[action][0]!))];
  }
}

const FINGERS: Partial<Record<Action, string>> = { strike: 'sword', block: 'block', throw: 'throw', take: 'take', roll: 'roll', jump: 'jump', pause: 'pause' };

/** What to press for it, empty if this device has nothing for it */
export function glyph(kind: DeviceKind, action: Action): HTMLElement {
  const inside = (): HTMLElement[] => {
    if (isPad(kind)) {
      const letter = LETTERS[kind]?.[action];
      return [svg(pad(action)!, ['move', 'look', 'strike', 'block', 'throw'].includes(action) ? 'wide' : ''), ...(letter ? [make('b', {}, letter)] : [])];
    }
    switch (kind) {
      case 'touch': return action === 'move' ? [svg(LEFT_STICK)] : FINGERS[action] ? [icon(FINGERS[action], undefined)] : [];
      // Its buttons have words on them
      case 'phone': return action === 'move' ? [svg(LEFT_STICK)] : t().ui.phone[action] ? [key(t().ui.phone[action]!)] : [];
      default: return keys(action, kind as KeyLayout | 'mouse');
    }
  };
  return make('span.glyph', {}, ...inside());
}
