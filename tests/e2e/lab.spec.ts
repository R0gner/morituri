/** The lab on a phone that lies on its side, with fingers alone. */
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });

test('the lab on a phone: choose in two steps, stop, one picture on, turn, come closer, and the address says what is seen', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?language=en#lab=stand-sword');
  const clock = page.locator('.lab output'), canvas = page.locator('.lab-views canvas'), slow = { timeout: 40_000 };
  await expect(canvas).toHaveCount(1, slow);
  await expect(clock).not.toHaveText('0.00', slow);
  // Everything can be hit with a finger and lies on the page
  const fits = (): Promise<string[]> => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.lab button, .lab a, .lab input')].filter((e) => e.offsetParent).flatMap((e) => {
    const { top, left, right, width, height } = e.getBoundingClientRect(), inside = !!e.closest('.choose nav');
    return width >= 44 && height >= 44 && left >= 0 && right <= innerWidth && (inside || (top >= 0 && top + height <= innerHeight)) ? [] : [`${e.textContent} ${width} ${height}`];
  }));
  expect(await fits()).toEqual([]);

  await page.getByRole('button', { name: 'Sword: Stand' }).tap();
  await page.getByRole('button', { name: 'Spear', exact: true }).tap();
  expect(await fits()).toEqual([]);
  await page.getByRole('link', { name: 'Strikes, quickly one after the other' }).tap();
  await expect(page.locator('.choose')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Spear: Strikes, quickly one after the other' })).toBeVisible(slow);
  await page.getByRole('button', { name: 'Stop' }).tap();
  await page.locator('.lab input').fill('0.5');
  await page.getByRole('button', { name: 'One picture on' }).tap();
  await expect(clock).toHaveText('0.52');
  await expect.poll(() => page.evaluate(() => location.hash)).toBe('#lab=strike-spear&t=0.52');

  // Paused, so whatever changes in the picture was done by the fingers
  const seen = async (): Promise<string> => { await page.waitForTimeout(600); return (await canvas.screenshot({ timeout: 40_000 })).toString('base64'); };
  const fingers = await page.context().newCDPSession(page), touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]): Promise<unknown> => fingers.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const pictures = [await seen()];
  expect(await seen()).toBe(pictures[0]);
  await touch('touchStart', [400, 150]); await touch('touchMove', [500, 160]); await touch('touchEnd');
  pictures.push(await seen());
  await touch('touchStart', [400, 200], [460, 200]); await touch('touchMove', [330, 200], [530, 200]); await touch('touchEnd');
  pictures.push(await seen());
  for (const name of ['Above', 'Front', 'Side', 'Back']) { await page.getByRole('button', { name, exact: true }).tap(); pictures.push(await seen()); }
  expect(new Set(pictures).size).toBe(pictures.length);

  // Whoever gets this address sees the same
  await page.reload();
  await expect(clock).toHaveText('0.52', slow);
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  expect(errors).toEqual([]);
});
