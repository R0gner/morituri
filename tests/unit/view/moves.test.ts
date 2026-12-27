/** No arm in the chest, no blade in the sand, no foot that slides: every movement of the lab stays within what is reached so far. The list: npm run moves */
import { expect, test, vi } from 'vitest';
import { DEMOS } from '../../../src/view/fighter/lab';
import { KINDS, line, look, worst, type Found, type Kind } from '../../../tools/movements';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

/** The worst single one, and all together as `bad` counts them. Whoever repairs something makes these smaller, never larger. */
// slides: 6 before the jump became a throw forward. The old movement only stands in for it, the new ones (#49) bring this back down.
const MOST: Readonly<Record<Kind, readonly [number, number]>> = { limb: [0.146, 102], weapon: [0.121, 37], sand: [0.0665, 3], slides: [3.28, 7.5], joint: [65.1, 106], turn: [52.8, 301], jump: [15.7, 541], cloth: [0.141, 219] };

test('no movement of the lab is worse than it was', () => {
  const found: Found[] = DEMOS.flatMap((move) => look(move));
  for (const kind of KINDS) {
    const all = worst(found.filter((f) => f.kind === kind)), [most, together] = MOST[kind], list = all.slice(0, 5).map(line).join('\n');
    expect(all.filter((f) => f.most > most).map(line).join('\n'), kind).toBe('');
    // thrown-sword throws just like throw-sword and is there for whoever is hit (stuck.test.ts): it does not count twice
    expect(all.filter((f) => !f.move.startsWith('thrown-')).reduce((n, f) => n + f.bad, 0), `${kind}, all together. The worst:\n${list}`).toBeLessThanOrEqual(together);
  }
}, 60_000);
