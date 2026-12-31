/**
 * Nothing in the picture goes back and forth, jumps, flickers, or is suddenly there or gone. Screens show 60, 75, 144 or 165 pictures per
 * second and the rules know 60, so whatever is taken from a step and not blended comes in jumps, and somebody who walks evenly has two
 * faces next to each other (#45). What is looked at and what is fine: tools/check/adapter.ts. The same from the command line: npm run look
 */
import { check, compare, textOf } from 'couchgames-check/check';
import { expect, test, vi } from 'vitest';
import subject from '../../../tools/check/adapter';

vi.mock('../../../src/view/renderer', async () => (await import('../../../tools/check/pretended')).renderer);
vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), ...(await import('../../../tools/check/pretended')).model }));

test('nothing looks wrong at any picture rate', async () => {
  const report = await check(subject);
  expect(report.findings.length, textOf(report, subject)).toBe(0);
}, 240_000);          // 20 s alone, four times as long while others compute here

test('a recorded game plays the same again', async () => {
  for (const [name, play] of Object.entries(subject.plays)) expect(await compare(subject, subject, play), name).toBeNull();
}, 60_000);
