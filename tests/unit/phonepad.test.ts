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
  const does = { handLeft: input.hand[0], handRight: input.hand[1], throwLeft: input.throw[0], throwRight: input.throw[1], roll: input.roll, jump: input.jump, block: input.block };
  const [action] = Object.entries(does).filter(([, on]) => on).map(([k]) => k);
  expect([en.ui.phone[action!], de.ui.phone[action!]]).toEqual([name.en, name.de]);
});
