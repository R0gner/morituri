/** No arm in the chest, no blade in the sand, no foot that slides: every movement of the lab stays within what is reached so far. The list: npm run moves */
import { expect, test, vi } from 'vitest';
import { DEMOS } from '../../../src/view/fighter/lab';
import { KINDS, line, look, worst, type Found, type Kind } from '../../../tools/movements';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

/** The worst single one, and all together as `bad` counts them. Whoever repairs something makes these smaller, never larger. */
const MOST: Readonly<Record<Kind, readonly [number, number]>> = { limb: [0.146, 100], weapon: [0.121, 35], sand: [0.0665, 2], slides: [1.7, 2.1], joint: [65.1, 102], turn: [52.8, 291], jump: [15.7, 523], cloth: [0.141, 211] };

/** All together for those who throw themselves forward and miss, with everything in their hands. The sums above are without them. */
const MISSED: Readonly<Record<Kind, number>> = { limb: 0.2, weapon: 1.5, sand: 0.2, slides: 3.4, joint: 3.2, turn: 23, jump: 36, cloth: 7.1 };

/** The same for those who block with fists or a weapon, which came later */
const GUARDED: Readonly<Record<Kind, number>> = { limb: 3.5, weapon: 0.2, sand: 0.1, slides: 0.1, joint: 1, turn: 7, jump: 27, cloth: 10 };
const guarded = (f: Found): boolean => /^(guard-|parry|fists-up)/.test(f.move);

test('no movement of the lab is worse than it was', () => {
  const found: Found[] = DEMOS.flatMap((move) => look(move)), sum = (all: Found[]): number => all.reduce((n, f) => n + f.bad, 0);
  for (const kind of KINDS) {
    const all = worst(found.filter((f) => f.kind === kind)), [most, together] = MOST[kind], list = all.slice(0, 5).map(line).join('\n'), missed = (f: Found): boolean => f.move.startsWith('miss');
    expect(all.filter((f) => f.most > most).map(line).join('\n'), kind).toBe('');
    // thrown-sword throws just like throw-sword and is there for whoever is hit (stuck.test.ts): it does not count twice
    expect(sum(all.filter((f) => !f.move.startsWith('thrown-') && !missed(f) && !guarded(f))), `${kind}, all together. The worst:\n${list}`).toBeLessThanOrEqual(together);
    expect(sum(all.filter(guarded)), `${kind}, all that block together`).toBeLessThanOrEqual(GUARDED[kind]);
    expect(sum(all.filter(missed)), `${kind}, all that miss together`).toBeLessThanOrEqual(MISSED[kind]);
  }
}, 60_000);
