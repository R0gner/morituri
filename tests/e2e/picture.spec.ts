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
    // What is painted on the sand lies where it happened and not mirrored: blood in the upper half, none in the lower one
    await page.evaluate(async () => {
      const { game } = window.morituri, { width, height } = game.world!.arena;
      game.step(1);
      (game as unknown as { events: object[] }).events.push({ type: 'death', who: 0, by: 1, kind: 'sword', angle: 0, x: width / 2, y: height * 0.36 });
      for (let i = 0; i < 4; i++) { game.step(20); await new Promise((done) => requestAnimationFrame(done)); }
    });
    const [above, below] = await page.evaluate(async (file) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${file}`)).blob()), c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      c.drawImage(image, 0, 0);
      return [0.36, 0.64].map((y) => {
        const { data } = c.getImageData(image.width / 2 - 5, image.height * y - 10, 40, 20);
        let red = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i]! > 2.5 * data[i + 1]!) red++;
        return red / (data.length / 4);
      });
    }, (await page.screenshot()).toString('base64'));
    expect(above).toBeGreaterThan(0.3);
    expect(below).toBeLessThan(0.05);
    await page.goto('about:blank');
    await page.goto(`/?renderer=${renderer}#lab=placeholder&t=0.5`);
    await expect(page.locator('.lab-views canvas')).toHaveCount(2);
    await expect(page.locator('.lab output')).toHaveText('0.50');
    expect(errors).toEqual([]);
  });
}
