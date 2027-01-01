/** Online without the lobby: open a room, join it with the link or the code, several at one device, away and back. With the real server. */
import { expect, test, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { startServer, type Running } from '../../server/server';
import type { Line } from '../../src/line';
import type { Room } from '../../src/net/room';
import { rulesNow } from '../../tools/rules.mjs';
import { calm, controllers, started } from './helpers';

let server: Running, pages: Page[] = [];
const start = (at = 0): Promise<Running> => startServer({ at, build: 'test', version: rulesNow(), origins: null, page: `dist-test/${process.env['MORITURI_PORT']}` });
test.beforeEach(async () => { server = await start(); pages = []; });
test.afterEach(async () => { for (const p of pages) await p.context().close(); await server.close(); });

const LEFT_ONE = 2, YES = 0, DOWN = 13, RIGHT = 15;
const address = (hash = ''): string => `http://localhost:${server.port}/?draw=off&language=en${hash}`;
const visit = async (browser: Browser, hash = '', options: BrowserContextOptions = {}): Promise<Page> => {
  const page = await (await browser.newContext(options)).newPage();
  pages.push(page);
  await page.goto(address(hash));
  await started(page);
  return page;
};
const state = (page: Page): Promise<string> => page.evaluate(() => window.morituri.flow.state);
const names = (page: Page): Promise<string[]> => page.locator('.start .place:not(.bot):not(.free) .name').allTextContents();
const code = async (page: Page): Promise<string> => { await expect(page.locator('.room .code')).toHaveText(/^Room [A-Z]{4}$/); return (await page.locator('.room .code').textContent())!.replace(/^Room| /g, ''); };
const fight = async (page: Page): Promise<void> => {
  await page.evaluate(() => { const f = window.morituri.flow as unknown as { deaf: number; joined: number; fresh: Map<string, number> }; f.deaf = f.joined = 0; f.fresh.clear(); });
  await page.getByRole('button', { name: 'Fight' }).click();
};
const playing = async (): Promise<number> => (JSON.parse(await (await fetch(`http://localhost:${server.port}/healthz`)).text()) as { playing: number }).playing;

test('keyboard and mouse open a room, the link brings somebody with fingers, a match, and out again', async ({ browser }) => {
  const ada = await visit(browser);
  await ada.keyboard.press('Space');
  await ada.getByRole('button', { name: 'Online' }).click();
  await ada.getByRole('button', { name: 'Open a room' }).click();
  const room = await code(ada);
  expect(ada.url()).toContain(`#room=${room}`);
  await ada.getByRole('button', { name: 'Invite' }).click();
  await expect(ada.locator('.scan svg')).toBeVisible();
  await expect(ada.locator('.link')).toContainText(`#room=${room}`);
  await ada.getByRole('button', { name: 'Done' }).click();

  const ben = await visit(browser, `#room=${room}`, { viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true });
  // Whoever has only looked has no place yet
  await expect(ben.locator('.start .place .name').first()).toHaveText('Flamma');
  await ben.getByRole('button', { name: 'Tap here' }).tap();
  await expect.poll(() => names(ada)).toEqual(['Flamma', 'Verus']);
  await expect(ada.locator('.news')).toContainText('Verus plays');
  const colors = await ben.locator('.start .place:not(.bot):not(.free) .shield .icon').evaluateAll((all) => all.map((e) => (e as HTMLElement).style.color));
  expect(new Set(colors).size).toBe(2);
  // A name is seen by the others
  await ben.locator('button.name').tap();
  await ben.getByRole('textbox').fill('Ben <i>');
  await ben.getByRole('button', { name: 'Done' }).tap();
  await expect.poll(() => names(ada)).toEqual(['Flamma', 'Ben <i>']);
  expect(await playing()).toBe(0);

  // Everybody is ready on their own device, and the others see it
  const begin = (p: Page) => p.locator('[data-go=fight]');
  await expect(begin(ben)).toHaveText('Ready');
  await begin(ben).tap();
  await expect(ada.locator('.place.ready .name')).toHaveText(['Ben <i>']);
  await expect(begin(ben)).toHaveText('Waiting for Flamma');
  // The shield takes it back, as whoever wants another colour would do
  await ben.locator('button.shield').tap();
  await expect(ada.locator('.place.ready')).toHaveCount(0);
  await begin(ben).tap();
  await expect(begin(ada)).toHaveText(/Ready$/);
  await calm(ada);
  await begin(ada).click();
  await expect(ben.locator('.place.ready .name')).toHaveText(['Ben <i>', 'Flamma']);
  await expect(begin(ben)).toHaveText('Fight');
  expect(await playing()).toBe(0);

  await fight(ada);
  for (const p of [ada, ben]) await expect.poll(() => state(p)).toBe('fight');
  // One window is 16:9 and the other one is not: the arena is the same for both
  for (const p of [ada, ben]) expect(await p.evaluate(() => { const { width, height } = window.morituri.game.world!.arena; return width / height; })).toBe(16 / 9);
  await expect.poll(playing).toBeGreaterThan(0);
  const people = (p: Page): Promise<string[]> => p.evaluate(() => window.morituri.game.match!.people.filter((id) => !id.startsWith('bot-')));
  expect(await people(ada)).toEqual(await people(ben));
  expect(await people(ada)).toHaveLength(2);

  // Loaded again: the same place, in the middle of it
  const before = await people(ada);
  await ada.reload();
  await started(ada);
  await expect.poll(() => state(ada)).toBe('fight');
  expect(await people(ada)).toEqual(before);

  // Out of the room in the pause. The other one goes on alone.
  await ada.keyboard.press('Escape');
  await ada.getByRole('button', { name: 'Leave the room' }).click();
  await expect.poll(() => state(ada)).toBe('menu');
  expect(ada.url()).not.toContain('room');
  await expect.poll(() => names(ada)).toEqual(['Flamma']);
  await expect.poll(() => people(ben)).toHaveLength(1);
  expect(await state(ben)).toBe('fight');
});

test('with controllers alone: two at one device, the code typed with the letters on the screen', async ({ browser }) => {
  const ada = await visit(browser);
  await ada.keyboard.press('Space');
  await ada.getByRole('button', { name: 'Online' }).click();
  await ada.getByRole('button', { name: 'Open a room' }).click();
  const room = await code(ada), page = await (await browser.newContext()).newPage();
  pages.push(page);
  const pads = await controllers(page);
  await page.goto(address());
  await started(page);
  await pads.press(0, YES);
  await pads.press(1, YES);
  await page.evaluate(() => { const f = window.morituri.flow as unknown as { askCode(): void; kind: string }; f.kind = 'nintendo'; f.askCode(); });
  // The first letter is chosen already
  await pads.press(0, YES);
  await pads.press(0, RIGHT);
  await pads.press(0, YES);
  await expect(page.getByRole('textbox', { name: 'Code' })).toHaveValue('AB');
  for (let i = 0; i < 2; i++) await pads.press(0, LEFT_ONE);
  await expect(page.getByRole('textbox', { name: 'Code' })).toHaveValue('');
  for (const letter of room) await page.locator(`[data-go="letter-${letter}"]`).click();
  await expect.poll(() => names(page)).toHaveLength(3);
  await expect.poll(() => names(ada)).toHaveLength(3);
  expect(new Set(await names(ada)).size).toBe(3);
  await expect(page.locator('.start .holds')).toHaveText(['Controller 1', 'Controller 2', 'Online']);
  // One of them leaves, the other one stays
  await page.evaluate(() => { (window.morituri.flow as unknown as { deaf: number }).deaf = 0; });
  await pads.press(1, LEFT_ONE);
  await expect(page.getByRole('heading', { name: 'Give up your place?' })).toBeVisible();
  await pads.press(1, DOWN);
  await pads.press(1, YES);
  await expect.poll(() => names(ada)).toHaveLength(2);
});

test('a wrong code says so, and a server that starts again brings everybody together', async ({ browser }) => {
  const ada = await visit(browser);
  await ada.keyboard.press('Space');
  await ada.getByRole('button', { name: 'Online' }).click();
  await ada.getByRole('button', { name: 'Join with a code' }).click();
  await ada.getByRole('textbox').fill('zz zz');
  await calm(ada);
  await ada.keyboard.press('Enter');
  await expect(ada.getByText('There is no room with this code')).toBeVisible();
  await ada.getByRole('button', { name: 'Got it' }).click();
  await ada.getByRole('button', { name: 'Online' }).click();
  await ada.getByRole('button', { name: 'Open a room' }).click();
  const room = await code(ada), ben = await visit(browser, `#room=${room}`);
  await ben.keyboard.press('Space');
  await expect.poll(() => names(ada)).toHaveLength(2);
  const { port } = server;
  await server.close();
  await expect(ada.locator('.note')).toContainText('Connection lost');
  server = await start(port);
  await expect(ada.locator('.note')).toBeHidden();
  for (const p of [ada, ben]) await expect.poll(() => p.evaluate(() => (window as unknown as { morituri: { flow: { line: Line } } }).morituri.flow.line.client.members.filter((m) => m.here).length)).toBe(2);
  expect(await code(ben)).toBe(room);
});

test('a room that is closed or does not let somebody in says so, and a controller alone gets back in or out', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  pages.push(page);
  const pads = await controllers(page), press = async (button: number): Promise<void> => { await page.evaluate(() => { (window.morituri.flow as unknown as { deaf: number }).deaf = 0; }); await pads.press(0, button); };
  await page.goto(address());
  await started(page);
  await press(YES);
  await page.evaluate(() => { (window.morituri.flow as unknown as { ways: { online(): void } }).ways.online(); });
  await page.getByRole('button', { name: 'Open a room' }).click();
  const room = await code(page), game = (): Room => (server.rooms.find(room) as unknown as { runner: { game: Room } }).runner.game;
  await expect.poll(() => names(page)).toHaveLength(1);
  // As if half an hour had gone by
  const close = (): void => { (game() as unknown as { untouched: number }).untouched = 31 * 60 * 60; };
  close();
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(page.getByText('nobody has done anything for half an hour')).toBeVisible();
  expect(server.rooms.size).toBe(0);
  await press(YES);
  await expect(again).toBeHidden();
  await expect.poll(() => server.rooms.size).toBe(1);
  expect(await code(page)).toBe(room);
  await expect.poll(() => names(page)).toHaveLength(1);
  // A room that wants nobody else
  const ben = await visit(browser);
  Object.assign(game(), { join: () => 'not today' });
  await ben.goto(address(`#room=${room}`));
  await ben.reload();
  await started(ben);
  await ben.keyboard.press('Space');
  await expect(ben.getByText('The room does not let this device in')).toBeVisible();
  await expect(ben.getByRole('button', { name: 'Try again' })).toBeVisible();
  // Out of it
  close();
  await expect(again).toBeVisible();
  await press(DOWN);
  await press(YES);
  await expect.poll(() => state(page)).toBe('menu');
  await expect(again).toBeHidden();
  expect(page.url()).not.toContain('room');
});
