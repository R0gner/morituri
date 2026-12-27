/** That something is drawn at all. How it looks is for people. Without a graphics chip this is slow, so there is only one. */
import { expect, test } from '@playwright/test';
import { started } from './helpers';

for (const renderer of ['', 'old']) {
  test.setTimeout(120_000);
  test(`draws bots and the lab with the ${renderer || 'new'} renderer`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto(`/?renderer=${renderer}#play=bots&arena=sands&seed=3&speed=2`);
    await started(page);
    await expect.poll(() => page.evaluate(() => window.morituri.game.world!.step), { timeout: 40_000 }).toBeGreaterThan(20);
    // The shaders are made at the side and the picture appears when they are there. Without a graphics chip that takes its time.
    await expect(page.locator('#stage canvas').first()).toHaveCSS('opacity', '1', { timeout: 40_000 });
    // Sand, stands and four colours: a picture with one colour only is a small file
    expect((await page.screenshot()).length).toBeGreaterThan(8_000);
    await page.goto('about:blank');
    await page.goto(`/?renderer=${renderer}#lab=placeholder&t=0.5`);
    await expect(page.locator('.lab-views canvas')).toHaveCount(2);
    await expect(page.locator('.lab output')).toHaveText('0.50');
    expect(errors).toEqual([]);
  });
}
