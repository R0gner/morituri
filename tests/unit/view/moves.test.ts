/** No arm in the chest, no blade in the sand, no foot that slides: every movement of the lab stays within what is reached so far. The list: npm run moves */
import { expect, test, vi } from 'vitest';
import { DEMOS } from '../../../src/view/fighter/lab';
import { KINDS, line, look, worst, type Found, type Kind } from '../../../tools/movements';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

/** The worst single one, and all together as `bad` counts them. Whoever repairs something makes these smaller, never larger. */
const MOST: Readonly<Record<Kind, readonly [number, number]>> = { limb: [0.143, 149], weapon: [0.116, 45], sand: [0.136, 4], slides: [3.28, 6], joint: [78.1, 152], turn: [88.5, 662], jump: [33.8, 910] };

test('no movement of the lab is worse than it was', () => {
  const found: Found[] = DEMOS.flatMap((move) => look(move));
  for (const kind of KINDS) {
    const all = worst(found.filter((f) => f.kind === kind)), [most, together] = MOST[kind], list = all.slice(0, 5).map(line).join('\n');
    expect(all.filter((f) => f.most > most).map(line).join('\n'), kind).toBe('');
    expect(all.reduce((n, f) => n + f.bad, 0), `${kind}, all together. The worst:\n${list}`).toBeLessThanOrEqual(together);
  }
}, 60_000);
