/** No arm in the chest, no blade in the sand, no foot that slides: every movement of the lab stays within what is reached so far. The list: npm run moves */
import { expect, test, vi } from 'vitest';
import { DEMOS } from '../../../src/view/fighter/lab';
import { KINDS, line, look, PAIRED, worst, type Found, type Kind } from '../../../tools/movements';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

/** The helmet counts since #81, and `joint` is what goes beyond a person since then. The worst single one, and all together as `bad` counts them. Whoever repairs something makes these smaller, never larger. */
const MOST: Readonly<Record<Kind, readonly [number, number]>> = { limb: [0.135, 86], weapon: [0.104, 23], sand: [0.041, 3.3], slides: [1.7, 2.1], joint: [96.9, 430], turn: [46, 195], jump: [15.7, 475], cloth: [0.137, 201] };

/** All together for those who throw themselves forward and miss, with everything in their hands. The sums above are without them. */
const MISSED: Readonly<Record<Kind, number>> = { limb: 2.1, weapon: 1.8, sand: 0.2, slides: 3.4, joint: 16, turn: 23, jump: 36, cloth: 7.1 };

/** The same for those who block with fists or a weapon, which came later */
const GUARDED: Readonly<Record<Kind, number>> = { limb: 0.5, weapon: 0.9, sand: 0.1, slides: 0.1, joint: 6.1, turn: 2.2, jump: 20, cloth: 7.5 };
const guarded = (f: Found): boolean => /^(guard-|fists-up)/.test(f.move);

/**
 * Joints that still go further than those of a person (`PERSON` in limits.ts), the worst first: which movements, which joints, by how many
 * degrees at most, and why. Whoever repairs one makes its number smaller or takes it out. A new one is repaired and not written down here.
 */
const KNOWN: readonly (readonly [RegExp, RegExp, number, string])[] = [
  [/pin-sword/, /elbow|wrist/, 93, 'pulls the blade out of somebody who lies there, point down: the hand would have to take hold of it the other way around'],
  [/pin-greatsword/, /elbow|arm|wrist|shoulder|thigh/, 91, 'pulls the blade out of somebody who lies there, and the hands stay where they are on the short handle'],
  [/^die-(left|right)/, /knee|thigh/, 73, 'spun around over a foot that stays where it is'],
  [/longSpear/, /elbow|arm|wrist|shoulder|neck|thigh/, 65, 'the left hand is far behind on the shaft, and in the second blow it goes across in front of the chest'],
  [/halberd/, /elbow|arm|wrist|shoulder/, 57, 'its other end comes down on somebody who lies there, close to the body'],
  [/greatsword/, /elbow|arm|wrist|shoulder|thigh/, 47, 'one full turn with both hands on a short handle: the left arm goes across the chest, and a leg stays behind'],
  [/^(throw|show|strike|lying|thrown|miss)-/, /arm|wrist|shoulder|neck|thigh/, 29, 'the end of a swing, a few pictures long'],
  [/^(left|stagger|hit|near|block)-/, /neck|thigh/, 27, 'the head stays with the enemy and the feet stay on the ground while the body turns'],
  [/^win-joy-/, /wrist/, 24, 'a stone or a shield comes down with them'],
  [/^walk-/, /knee|thigh/, 19, 'a long step to the side'],
];
/** The tables say how far a joint goes slowly. The swing of an arm takes it a little further, and so far nobody sees it. */
const SWING = 15, PASSES = 0.05;

let shown: Found[] | undefined;
const all = (): Found[] => (shown ??= DEMOS.flatMap((move) => look(move)));

test('no joint goes further than that of a person, with everything one can hold in both hands', () => {
  const over = worst([...all(), ...PAIRED.flatMap((move) => look(move, 2))]).filter((f) => f.kind === 'joint' && f.most > SWING && f.long > PASSES), rowOf = (f: Found): number => KNOWN.findIndex(([move, joint]) => move.test(f.move) && joint.test(f.what));
  expect(over.filter((f) => f.most > (KNOWN[rowOf(f)]?.[2] ?? 0)).map(line).join('\n'), 'further than a person can').toBe('');
  const left = KNOWN.map((_, i) => Math.max(0, ...over.filter((f) => rowOf(f) === i).map((f) => f.most)));
  expect(KNOWN.filter(([, , most], i) => left[i]! < most - 5).map(([move, joint, most]) => `${move} ${joint}: ${most}`), 'better than the list says: make the number smaller').toEqual([]);
}, 60_000);

test('no movement of the lab is worse than it was', () => {
  const found = all(), sum = (all: Found[]): number => all.reduce((n, f) => n + f.bad, 0);
  for (const kind of KINDS) {
    const those = worst(found.filter((f) => f.kind === kind)), [most, together] = MOST[kind], list = those.slice(0, 5).map(line).join('\n'), missed = (f: Found): boolean => f.move.startsWith('miss');
    expect(those.filter((f) => f.most > most).map(line).join('\n'), kind).toBe('');
    // thrown-sword throws just like throw-sword and is there for whoever is hit (stuck.test.ts): it does not count twice
    expect(sum(those.filter((f) => !f.move.startsWith('thrown-') && !missed(f) && !guarded(f))), `${kind}, all together. The worst:\n${list}`).toBeLessThanOrEqual(together);
    expect(sum(those.filter(guarded)), `${kind}, all that block together`).toBeLessThanOrEqual(GUARDED[kind]);
    expect(sum(those.filter(missed)), `${kind}, all that miss together`).toBeLessThanOrEqual(MISSED[kind]);
  }
}, 60_000);
