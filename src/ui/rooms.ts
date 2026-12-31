/** Playing online without a lobby: a room of one's own, or one somebody has given a code for. */
import qrcode from 'qrcode-generator';
import { t } from '../i18n';
import type { DeviceKind } from '../input';
import { fill, icon, make, svg } from './dom';
import { glyph } from './glyph';
import { plate, type Screen } from './menu';
import { erased, letterKeys } from './person';

export function onlineScreen(ways: { open(): void; join(): void; close(): void }): Screen {
  const words = t().ui.rooms, open = plate('open', words.open, ways.open);
  return {
    first: open, back: ways.close,
    element: make('section.pause', {}, make('h2', {}, words.title), make('p', {}, words.about), make('div.column', {}, open, plate('join-room', words.join, ways.join), plate('done', t().ui.settings.back, ways.close))),
  };
}

export interface CodeWays { /** What stays of something typed or pasted */ read(text: string): string; letters: string; length: number; join(code: string): void; close(): void }
export function codeScreen(kind: DeviceKind, { read, letters, length, join, close }: CodeWays): Screen {
  const words = t().ui.rooms, pad = kind === 'pad' || kind === 'nintendo';
  const field = make('input', { type: 'text', tabIndex: -1, autocomplete: 'off', spellcheck: false, enterKeyHint: 'go' });
  field.setAttribute('aria-label', words.code);
  field.setAttribute('autocapitalize', 'characters');
  field.dataset['go'] = 'text';
  field.onclick = () => field.focus();
  const go = plate('go', words.go, () => { if (field.value.length === length) join(field.value); });
  const say = (text: string): void => { field.value = read(text); go.classList.toggle('waits', field.value.length < length); };
  // No maxLength: whoever pastes the whole link has pasted the code
  field.oninput = () => say(field.value);
  say('');
  const erase = (): void => say(erased(field.value)), rows = [0, 1, 2].map((i) => letters.slice((i * letters.length) / 3, ((i + 1) * letters.length) / 3));
  // Nobody has to look for the button after the last letter
  const type = (c: string): void => { say(field.value + c); if (field.value.length === length) join(field.value); };
  const keys = pad ? letterKeys(rows, type, plate('erase', t().ui.person.erase, erase, glyph(kind, 'name'))) : null;
  if (!pad && kind !== 'touch') queueMicrotask(() => field.focus());
  return {
    first: keys?.querySelector<HTMLElement>('button') ?? go, back: close,
    press(what) { if (!pad || what !== 'name') return false; erase(); return true; },
    element: make('section.person.code', {}, make('h2', {}, words.enter), field, keys, make('div.row', {}, go, plate('cancel', t().ui.settings.back, close, pad ? glyph(kind, 'back') : null))),
  };
}

/** Dark on light with a wide rim, as every camera wants it */
export function scan(link: string): HTMLElement {
  const code = qrcode(0, 'M'), rim = 4;
  code.addData(link);
  code.make();
  const many = code.getModuleCount(), size = many + rim * 2, dots: string[] = [];
  for (let y = 0; y < many; y++) for (let x = 0; x < many; x++) if (code.isDark(y, x)) dots.push(`M${x + rim} ${y + rim}h1v1h-1z`);
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path fill="#1c0f05" d="${dots.join('')}"/></svg>`, 'scan');
}
/** code: as it is shown */
export function inviteScreen(code: string, link: string, close: () => void): Screen {
  const words = t().ui.rooms, done = plate('done', t().ui.settings.done, close), short = link.replace(/^https?:\/\//, '');
  const copy = plate('copy', words.copy, () => {
    const say = (text: string): void => { copy.querySelector('span')!.textContent = text; };
    // Without https there is no clipboard, and the link can still be read
    void (navigator.clipboard?.writeText(link) ?? Promise.reject(new Error('no clipboard'))).then(() => say(words.copied), () => say(words.notCopied));
  });
  const share = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches ? plate('share', words.share, () => { void navigator.share({ title: t().title, url: link }).catch(() => undefined); }) : null;
  return {
    first: done, back: close,
    element: make('section.invite', {}, scan(link), make('div.side', {}, make('h2', {}, words.invite), make('p', {}, words.scan), make('p', {}, words.orCode), make('p.big-code', {}, code), make('p.link', {}, short), make('div.row', {}, share ?? copy, done))),
  };
}
/** Only on the first page of a room. code: '' as long as the server has not said it. */
export function roomRow(code: string, ways: { invite(): void; leave(): void }): HTMLElement {
  const words = t().ui.rooms;
  return make('div.row.room', {}, make('p.code', {}, code ? fill(words.room, { code }) : words.connecting), code ? plate('invite', words.invite, ways.invite) : null, plate('leave-room', words.leave, ways.leave, icon('leave')));
}
/** Why it did not work */
export function sorryScreen(text: string, close: () => void): Screen {
  const done = plate('done', t().ui.how.close, close);
  return { first: done, back: close, element: make('section.pause', {}, make('p.sorry', {}, text), make('div.column', {}, done)) };
}
