/**
 * Nothing clinks (#74): real rounds of bots, rendered without a clock, with everything somebody hears who has changed no setting. A short pitch above
 * 800 Hz may only sound where a weapon meets something. Before, there were three to four of the others every second, and about twelve at each end.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { listen } from './ear';

test.describe.configure({ mode: 'parallel' });

const BLOWS = new Set(['clash', 'block', 'deflect', 'wall', 'hit']), END = 5;
/** `REAL_SOUNDS=1` listens to the finished sounds in sounds/morituri/, where somebody has them (docs/architecture.md, "Finished sounds") */
const FILES = process.env['REAL_SOUNDS'] ? readFileSync('sounds/morituri/fight.ogg') : 'made';

for (const [people, SECONDS, short, files] of [[4, 70, false], [8, 70, false], [4, 34, true], [8, 70, false, FILES]] as const) test(`${short ? 'a whole match' : 'a fight'} of ${people}, and its end, without clinking${files ? ', with finished sounds' : ''}`, async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const { clinks, events, states, heard, seconds } = await listen(page, { people, seconds: SECONDS, seed: 3, short, files });
  const blows = events.filter((e) => BLOWS.has(e.type)), ends = states.filter((s) => s.phase === 'over' && s.at < SECONDS - END);
  const free = clinks.filter((c) => !blows.some((b) => c.at > b.at - 0.06 && c.at < b.at + 0.4)), after = ends.map((e) => free.filter((c) => c.at >= e.at && c.at < e.at + END).length);
  if (process.env['PRINT_SOUND_TABLE']) console.log(people, 'people:', free.length, 'without a blow, of', clinks.length, 'after each end', after, 'loudness of each second', seconds.join(' '));
  expect(errors).toEqual([]);
  // It has really listened to a fight
  expect(heard.filter((h) => h.recipe === 'step').length).toBeGreaterThan(100);
  expect(['file:crowdBed', 'file:killCheer', 'file:winCheer'].filter((name) => heard.some((h) => h.recipe === name))).toHaveLength(files ? 3 : 0);
  expect(blows.length).toBeGreaterThan(2);
  expect(ends.length).toBeGreaterThan(0);
  expect(states.some((e) => e.match)).toBe(short);
  expect(free.length / SECONDS).toBeLessThan(1);
  expect(Math.max(...after)).toBeLessThan(5);
});
