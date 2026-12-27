/** On a phone, on its side: as an app from the home screen, in full screen, and with everything inside of the picture. */
import { expect, test } from '@playwright/test';

test('can be put on the home screen as an app: the manifest and all icons are there', async ({ page, request }) => {
  await page.goto('/?draw=off');
  const address = (path: string | null): string => new URL(path!, page.url().split('?')[0]).href;
  const link = address(await page.locator('link[rel=manifest]').getAttribute('href')), file = await request.get(link);
  expect(file.headers()['content-type']).toContain('json');
  const { icons, display, orientation, start_url } = await file.json() as { icons: { src: string; sizes: string }[]; display: string; orientation: string; start_url: string };
  expect([display, orientation, new URL(start_url, link).pathname]).toEqual(['fullscreen', 'landscape', '/']);
  for (const { src, sizes } of [...icons, { src: await page.locator('link[rel=apple-touch-icon]').getAttribute('href'), sizes: '180x180' }]) {
    const icon = address(src);
    expect((await request.get(icon)).headers()['content-type']).toBe('image/png');
    expect(await page.evaluate(async (url) => { const i = new Image(); i.src = url; await i.decode(); return `${i.naturalWidth}x${i.naturalHeight}`; }, icon)).toBe(sizes);
  }
});
