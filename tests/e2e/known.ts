/**
 * What the check of the surfaces finds here and may stay: docs/surfaces.md of Couchgames. Every one is for one element and one rule, with
 * its limit: anything worse is still found.
 */
import type { SurfaceException } from 'couchgames-check/playwright';

export type As = 'screen' | 'phone';
/**
 * How small letters may be, in per cent of the height on a screen and in pixels on a phone. The game is written in 3.3 % and more. What is
 * less important has 1.8 to 2.6 %: a second line below something, what somebody holds, a long name, what stands on a key. Nobody has to
 * read those to play. On a phone it is the same with 13 px and down to 12: it lies on its side, and there is no height to give away.
 */
export const LETTERS: Readonly<Record<As, number>> = { screen: 1.8, phone: 12 };
/** On a screen there are controllers, keys and a mouse, and nobody taps */
export const TARGETS: Readonly<Record<As, number>> = { screen: 24, phone: 44 };

export interface Known extends SurfaceException {
  on: As;
  /** Parts of the names of the tests that show it for certain: there an exception that nothing needs is a finding. Left out: all tests with this device. */
  needed?: readonly string[];
}
/** Tests with more than six names in the bar */
const FULL = ['8 people', 'without a lobby, screen'];

export const KNOWN: readonly Known[] = [
  { on: 'screen', rule: 'cut-off', at: '.many .chip .name', limit: 110, reason: 'Eight of the longest names are wider than any screen, and a second line would cover the field. The beginning is enough, the shield with the colour is beside it, and names of up to seven letters are whole.', needed: FULL },
  { on: 'screen', rule: 'cut-off', at: '.why span', limit: 45, reason: 'The same in half of the height, for as long as somebody waits.' },
  { on: 'phone', rule: 'cut-off', at: '.place .name, .chip .name', limit: 110, reason: 'Eight names beside each other on a phone. In smaller letters nobody could read them, and the shield with the colour is beside them.' },
  { on: 'phone', rule: 'cut-off', at: '.why span', limit: 45, reason: 'Only when nearly everybody waits at the same time.', needed: [] },
  { on: 'phone', rule: 'covered', at: '.tag', limit: 100, reason: 'Names stand above the heads for three seconds, wherever somebody is. The buttons for the fingers get pale there.', needed: [] },
  { on: 'phone', rule: 'contrast', at: '.tag', limit: 1.2, reason: 'A name in the colour of its person. The dark or light edge around the letters has at least 3 to 1, which is enough for large letters, and these are only that on a screen.' },
  { on: 'phone', rule: 'covered', at: '.choices .turn', limit: 30, reason: 'The counter of pictures, for whoever has switched it on. It lets every tap through.', needed: [] },
  { on: 'phone', rule: 'small-target', at: '.letter', limit: 21, reason: 'The letters for whoever holds a controller. Whoever has only fingers gets the keyboard of the phone.', needed: ['without a lobby'] },
  { on: 'phone', rule: 'broken-word', at: '.link', limit: 100, reason: 'An address has no hyphens. The one of the tests is longer than the real one, which has one line.', needed: [] },
  // Real, but only another design of the bar could repair it
  { on: 'screen', rule: 'small-text', at: '.many .sign span', limit: 1.7, reason: 'With more than six people there is an eighth of the width for what a button does, in two lines of a bar that must not cover the field. The same is on the page about the buttons, in large letters.', needed: FULL },
  { on: 'screen', rule: 'small-text', at: '.many .sign kbd', limit: 1.2, reason: 'The same, for the name of the key or of the button of a phone.', needed: FULL },
];
