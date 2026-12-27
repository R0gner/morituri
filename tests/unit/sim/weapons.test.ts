/** The tables in the code are the ones in docs/rules.md. */
import { expect, test } from 'vitest';
import { FIST, WEAPONS, type Strike } from '../../../src/sim';
import { read } from '../../files';

const NAMES = { sword: 'sword', 'short spear': 'spear', axe: 'axe', 'round shield': 'roundShield', 'large shield': 'largeShield', greatsword: 'greatsword', halberd: 'halberd', 'long spear': 'longSpear', stone: 'stone' } as const;
const rows = read('docs/rules.md').split('\n').filter((l) => /^\| [a-z ]+ \| [12] \|/.test(l)).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
const times = (s: Strike): string => [s.windup, s.active, s.recover].map((n) => n.toFixed(2)).join(' / ');

test('all are there', () => expect(rows.map(([name]) => name).sort()).toEqual(['fist', ...Object.keys(NAMES)].sort()));

test.each(rows)('%s', (name, hands, time, reach, arc, _hit, thrown, before) => {
  const weapon = name === 'fist' ? null : WEAPONS[NAMES[name as keyof typeof NAMES]], strike = weapon?.strike ?? FIST;
  expect(time!.replace('bash ', '')).toBe(times(strike));
  expect([Number(reach), Number(arc)]).toEqual([strike.reach, Math.round((strike.arc * 180) / Math.PI)]);
  expect(Number(hands)).toBe(weapon?.hands ?? 1);
  if (weapon) expect([parseFloat(thrown!), Number(before)]).toEqual([weapon.throw.speed, weapon.throw.windup]);
});
