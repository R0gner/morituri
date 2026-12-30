/** Eight people who press everything at once: every round ends, nobody stands in a wall or outside, in all arenas. */
import { expect, test } from '@playwright/test';
import { choose, started } from '../helpers';

const ARENAS = ['sands', 'gates', 'columns', 'passage', 'pit', 'cross'];
/** Real rounds are over long before: after two minutes eight spears a second come from the stands */
const LONGEST = 240 * 60;

for (const arena of ARENAS) {
  test(`silly inputs in ${arena}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await choose(page, { fill: 0, goal: { kind: 'first', rounds: 99 } });
    await page.goto(`/?draw=off&seed=7&arena=${arena}`);
    await started(page);
    const wrong = await page.evaluate((longest) => {
      const { flow, game, hold } = window.morituri, out: string[] = [];
      // Controllers that are not there would count as lost
      (flow.roster as unknown as { has(): boolean }).has = () => true;
      for (const d of ['keys', 'pad-0', 'pad-1', 'pad-2', 'pad-3', 'pad-4', 'pad-5', 'pad-6']) flow.join(d);
      flow.fight(true);
      const world = game.world!, { walls, width, height } = world.arena;
      if (world.fighters.length !== 8) return [`${world.fighters.length} people`];
      let step = 0;
      for (; step < longest && world.phase !== 'over'; step++) {
        // All into one corner, along the walls, and in circles, by turns. Hands, throws and rolls all the time.
        world.fighters.forEach(({ person }, i) => {
          const way = step % 900 < 300 ? -2.4 : step % 900 < 600 ? i : step / 40 + i, on = (every: number): boolean => (step + i) % every < every / 2;
          hold(person, { moveX: Math.cos(way), moveY: Math.sin(way), lookX: 0, lookY: 0, hand: [on(22), on(34)], throw: [on(90), on(70)], roll: on(110), jump: on(26), block: on(50) });
        });
        game.step(1);
        for (const f of world.fighters) {
          const inside = walls.some((w) => f.x > w.x && f.x < w.x + w.width && f.y > w.y && f.y < w.y + w.height);
          if (inside || !(f.x >= 0 && f.x < width && f.y >= 0 && f.y < height)) out.push(`step ${step}: ${f.person} at ${f.x}, ${f.y}`);
        }
        if (out.length > 5) break;
      }
      if (step >= longest) out.push('the round does not end');
      return out;
    }, LONGEST);
    expect(wrong).toEqual([]);
    expect(errors).toEqual([]);
  });
}
