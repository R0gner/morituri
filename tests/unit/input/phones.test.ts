/** A phone that is a controller says something all the time. If not, it is gone, long before the lobby says so. */
import { expect, test } from 'vitest';
import { Phone } from '../../../src/input/phones';

/** So many seconds of pictures, with a word every so often. When it was still and gone for the first time. */
function play(phone: Phone, seconds: number, every: number): { still: number; gone: number } {
  const out = { still: Infinity, gone: Infinity };
  for (let i = 0, next = every; i < seconds * 60; i++) {
    const now = i / 60;
    if (now >= next) { phone.heard('nothing'); next += every; }
    phone.pass(1 / 60);
    if (phone.still) out.still = Math.min(out.still, now);
    if (phone.gone) out.gone = Math.min(out.gone, now);
  }
  return out;
}

test('a phone that is closed: still after a second, gone after two', () => {
  const phone = new Phone();
  expect(play(phone, 10, 0.4)).toEqual({ still: Infinity, gone: Infinity });
  const { still, gone } = play(phone, 5, Infinity);
  expect(still).toBeLessThan(1);
  expect(gone).toBeGreaterThan(1.4);
  expect(gone).toBeLessThan(2.1);
  play(phone, 1.5, 0.3);
  expect(phone.gone).toBe(false);
});
test('gaps in a bad network are no reason, a phone that sleeps and wakes up once a second is', () => {
  const phone = new Phone();
  play(phone, 5, 0.3);
  for (let i = 0; i < 20; i++) { phone.heard('nothing'); expect(play(phone, 0.85, Infinity)).toEqual({ still: Infinity, gone: Infinity }); phone.heard('nothing'); expect(play(phone, 1.2, 0.3).gone).toBe(Infinity); }
  expect(play(phone, 15, 1.05).gone).toBeLessThan(12);
  expect(phone.gone).toBe(true);
});
test('a lobby that only says what is new is never silent', () => {
  const phone = new Phone();
  phone.heard('a'); phone.heard('b'); phone.heard('c');
  expect(play(phone, 20, Infinity)).toEqual({ still: Infinity, gone: Infinity });
});
