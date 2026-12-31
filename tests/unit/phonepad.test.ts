/** What the game says about the buttons of a phone is what stands on them: the lobby draws them from couchgame.json. */
import { checkDescription } from 'couchgames-sdk';
import { expect, test } from 'vitest';
import { de } from '../../src/i18n/de';
import { en } from '../../src/i18n/en';
import { readController } from '../../src/input/controller';
import { read } from '../files';

const json = JSON.parse(read('public/couchgame.json')) as { pad: { rows: { button: number; name: { en: string; de: string } }[][] } };
const buttons = json.pad.rows.flat();

test('the lobby understands the description', () => expect(checkDescription(json).problems).toEqual([]));

test.each(buttons)('button $button does what it is called', ({ button, name }) => {
  const pressed = Array.from({ length: 17 }, (_, i) => ({ pressed: i === button, touched: false, value: Number(i === button) }));
  const input = readController({ connected: true, axes: [0, 0, 0, 0], buttons: pressed } as unknown as Parameters<typeof readController>[0]);
  const { strike, block, throw: throws, take, roll, jump } = input, does = { strike, block, throw: throws, take, roll, jump };
  const [action] = Object.entries(does).filter(([, on]) => on).map(([k]) => k);
  expect([en.ui.phone[action!], de.ui.phone[action!]]).toEqual([name.en, name.de]);
});

test('all six are there, strike and block next to the thumb, and both can be held', () => {
  expect(buttons).toHaveLength(6);
  expect(json.pad.rows[0]).toMatchObject([{ button: 6, hold: true }, { button: 7, hold: true }]);
});
