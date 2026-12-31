/** Saying what one thinks of a sound in the ring (#lab=ring), to a made-up place that listens. By controller alone, by keyboard, and by fingers. */
import { expect, test, type Page } from '@playwright/test';
import type { List } from '../../src/ring/list';
import type { Note } from '../../src/ring/post';
import { pack } from '../../tools/recorded.mjs';
import { made, packs } from '../unit/sound/made';
import { controllers } from './helpers';

test.describe.configure({ mode: 'parallel' });
test.use({ launchOptions: { args: ['--render-node-override=/dev/null', '--disable-accelerated-video-decode', '--disable-accelerated-video-encode', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } });

interface Place { notes: Note[]; voices: { id: string; type: string; size: number }[]; packs: Record<string, string>; /** Its answer to notes */ status: number; errors: string[] }
async function opens(page: Page, language = 'en'): Promise<Place> {
  const place: Place = { notes: [], voices: [], packs: { fight: '/sounds/1/fight', ring: '/sounds/1/ring' }, status: 200, errors: [] }, first = packs();
  const more = pack([...['A', 'B', 'K', 'T'].map((take, i) => made({ slot: 'blow', take, hitAt: 0.1, words: `Sound ${take}` }, 0.4, 300 + i * 50)), made({ slot: 'metalWood', take: 'A', hitAt: 0.01 }, 0.3, 500)]);
  page.on('pageerror', (e) => place.errors.push(String(e)));
  await page.route('**/sounds/*/*', (route) => { const [version, name] = route.request().url().split('/').slice(-2) as [string, 'fight' | 'ring']; return route.fulfill({ body: version === '2' && name === 'ring' ? more : first[name] }); });
  await page.route('**/api/lab?*', (route) => route.fulfill({ json: { lab: 1, packs: place.packs, phone: true } }));
  await page.route('**/api/notes', (route) => { if (place.status === 200) place.notes.push(route.request().postDataJSON() as Note); return route.fulfill({ status: place.status, json: {} }); });
  await page.route('**/api/notes/*/voice', (route) => { place.voices.push({ id: route.request().url().split('/').slice(-2)[0]!, type: route.request().headers()['content-type']!, size: route.request().postDataBuffer()?.length ?? 0 }); return route.fulfill({ json: {} }); });
  await page.route('**/api/notes/*', (route) => (route.request().method() === 'GET' ? route.fulfill({ json: { state: 'text', text: 'Too much bass' } }) : route.fallback()));
  await page.goto(`/?draw=off&language=${language}&seed=1#lab=ring`);
  await ready(page);
  return place;
}
const ready = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.ring?.game.world);
  await page.evaluate(async () => { for (const name of ['fight', 'ring'] as const) await window.ring.recordings.load(name); await new Promise((done) => setTimeout(done)); });
};
/** Kills the one without a shield, in real time */
const kills = (page: Page): Promise<void> => page.evaluate(async () => {
  const nothing = { moveX: 0, moveY: 0, lookX: 0, lookY: -1, strike: false, block: false, throw: false, take: false, roll: false, jump: false };
  const { ring } = window, [me, to] = ring.stage.sure.world!.fighters;
  Object.assign(me!, { x: to!.x, y: to!.y + 1.4 });
  ring.step(20, nothing);
  for (let step = 0; step < 40; step++) { ring.step(1, { ...nothing, strike: step === 0 }); await new Promise((done) => setTimeout(done, 16)); }
  ring.game.auto = true;
});
const [UP, RIGHT, MINUS, STICK, LEFT] = [12, 15, 8, 11, 2];
const panel = (page: Page) => page.locator('.opinion'), state = (page: Page) => page.locator('.opinion-state');

test('by controller alone: one press and one direction, and the note says what it is about', async ({ page }) => {
  const pad = await controllers(page), place = await opens(page);
  await pad.plug(0);
  await page.keyboard.press('Shift');
  await pad.press(0, RIGHT);
  await kills(page);
  await pad.press(0, STICK);
  await expect(panel(page)).toContainText('Blow: A');
  await expect(panel(page)).toBeInViewport({ ratio: 1 });
  await pad.press(0, UP);
  await expect(panel(page)).toBeHidden();
  await expect(state(page)).toHaveText('Arrived');
  await expect(page.locator('.trial .on')).toContainText('super');
  expect(place.notes).toHaveLength(1);
  const [note] = place.notes;
  expect(note).toMatchObject({ game: 'morituri', kind: 'thumb', mark: 'up', about: { sound: { slot: 'blow', take: 'A' }, chosen: { blow: 'A', metalWood: 'drawn', killCheer: 'all' }, holds: { left: 'roundShield', right: 'sword' }, device: { by: 'nintendo' } } });
  expect(note!.about.events.map((e) => e.text)).toEqual(expect.arrayContaining([expect.stringMatching(/^hit player to bare, sword, kills/)]));
  expect(note!.about.packs['ring']).toMatch(/^[0-9a-f]{16}$/);
  expect(note!.about.version).toMatch(/^[0-9a-f]{9}\+?$|^unknown$/);

  // The other sounds of the same moment, and it closes by itself
  await pad.press(0, STICK);
  await pad.press(0, RIGHT);
  await expect(panel(page)).toContainText('Cry at a kill');
  await expect(panel(page)).toBeHidden({ timeout: 6000 });
  // The old button goes through all of them, and only where it stops arrives
  await pad.press(0, MINUS); await pad.press(0, MINUS);
  await expect.poll(() => place.notes.length).toBe(2);
  expect(place.notes[1]).toMatchObject({ kind: 'mark', mark: 'no', about: { sound: { slot: 'blow', take: 'A', at: null } } });
  expect(place.errors).toEqual([]);
});

test('held it records, the game is quiet meanwhile, and the left button throws it away', async ({ page }) => {
  const pad = await controllers(page), place = await opens(page), loud = (): Promise<number> => page.evaluate(() => (window as unknown as { ring: { settings: { master: number } } }).ring.settings.master);
  await pad.plug(0);
  await page.keyboard.press('Shift');
  await pad.hold(0, STICK);
  await expect(panel(page)).toContainText('Recording, talk now');
  expect(await loud()).toBe(0);
  // The made-up microphone beeps
  await expect.poll(() => page.locator('.opinion .loud i').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)).toBeGreaterThan(0.1);
  await page.waitForTimeout(600);
  await pad.hold(0, -1);
  await expect(state(page)).toHaveText('Understood: Too much bass');
  expect(await loud()).toBe(1);
  expect(place.notes.map((n) => n.kind)).toEqual(['voice']);
  expect(place.voices).toEqual([{ id: place.notes[0]!.id, type: 'audio/webm', size: expect.any(Number) }]);
  expect(place.voices[0]!.size).toBeGreaterThan(500);

  await pad.hold(0, STICK);
  await expect(panel(page)).toContainText('Recording');
  await pad.press(0, LEFT);
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('.trial-says')).toHaveText('Thrown away.');
  expect(await loud()).toBe(1);
  expect(place.notes).toHaveLength(1);
  expect(place.errors).toEqual([]);
});

test('by keyboard: letters of the field do not fight, and what cannot be sent waits, also for the next visit', async ({ page }) => {
  const place = await opens(page, 'de');
  place.status = 503;
  await page.keyboard.press('KeyT');
  await expect(state(page)).toContainText('1 warten noch');
  await page.keyboard.press('KeyB');
  await page.keyboard.type('wasd vgt: zu dumpf');
  expect(await page.evaluate(() => window.ring.stage.sure.world!.fighters[0]!.walked)).toBe(0);
  await page.keyboard.press('Enter');
  await expect(state(page)).toContainText('2 warten noch');
  // Escape only closes the field
  await page.keyboard.press('KeyB'); await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await page.reload();
  place.status = 200;
  await ready(page);
  await expect.poll(() => place.notes.map((n) => [n.kind, n.text ?? n.mark])).toEqual([['thumb', 'up'], ['text', 'wasd vgt: zu dumpf']]);
  await page.keyboard.down('KeyV');
  await expect(panel(page)).toContainText('Aufnahme läuft');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyV');
  await expect.poll(() => place.voices.length).toBe(1);
  expect(place.errors).toEqual([]);
});

test('without a microphone it says so and offers the field', async ({ page }) => {
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
  const place = await opens(page);
  await page.keyboard.down('KeyV');
  await expect(panel(page)).toContainText('The browser may not use the microphone. You can write instead.');
  await page.keyboard.up('KeyV');
  await page.keyboard.type('fine'); await page.keyboard.press('Enter');
  await expect.poll(() => place.notes.map((n) => n.text)).toEqual(['fine']);
  expect(place.errors).toEqual([]);
});

test('a phone talks for the ring, and the ring says what it is about', async ({ page, baseURL }) => {
  const place = await opens(page), id = 'mk1a2b3c-0123456789abcdef01234567', says = (what: string): string => `data: ${JSON.stringify({ what, id })}\n\n`;
  await page.route('**/api/mic', (route) => route.fulfill({ json: { token: 'abc', address: `${baseURL}/mikro?k=abc` } }));
  let turn = 0;
  // Each connection is one word, then it comes again
  await page.route('**/api/mic/abc/events', async (route) => { const words = ['here', 'begin', 'end']; if (turn === 0) await new Promise((done) => setTimeout(done, 800)); await route.fulfill(turn < 3 ? { contentType: 'text/event-stream', body: `retry: 700\n\n${says(words[turn++]!)}` } : { status: 404 }); });
  await page.reload();
  await ready(page);
  await page.getByRole('button', { name: 'Phone as microphone' }).click();
  await expect(page.locator('.opinion .scan')).toBeVisible();
  await expect(page.locator('.opinion .scan')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.trial-says')).toHaveText('The phone is connected.');
  await expect(panel(page)).toContainText('The phone is recording');
  await expect.poll(() => place.notes.map((n) => [n.id, n.kind, n.apart, n.about.sound.slot])).toEqual([[id, 'voice', true, 'blow']]);
  await expect(state(page)).toHaveText('Understood: Too much bass');
  await expect(page.locator('.trial-says')).toHaveText('The phone cannot be reached any more. Please open the code again.');
  expect(place.voices).toEqual([]);
  expect(place.errors).toEqual([]);
});

test('new sounds come without a new page, have a dot until they are heard, and only then', async ({ page }) => {
  const place = await opens(page), dots = page.locator('.trial .fresh');
  await expect(dots).toHaveCount(0);
  await page.getByRole('button', { name: 'Load new sounds' }).click();
  await expect(page.locator('.trial-says')).toHaveText('Nothing new yet.');
  place.packs = { ...place.packs, ring: '/sounds/2/ring' };
  await page.getByRole('button', { name: 'Load new sounds' }).click();
  await expect(page.locator('.trial-says')).toHaveText('New sounds are there: 1');
  await expect(dots).toHaveCount(1);
  expect(await page.evaluate(() => (window.ring as unknown as { list: List }).list.marks.variants('metalWood'))).toEqual(['', 'A']);
  await page.getByRole('button', { name: 'Blow: the one before' }).click();
  await expect(page.locator('.trial .on')).toContainText('Sound T');
  await expect(dots).toHaveCount(2);
  await kills(page);
  await expect(dots).toHaveCount(0);
  await page.reload();
  await ready(page);
  await expect(dots).toHaveCount(0);
  expect(place.errors).toEqual([]);
});

test('where nobody listens there are only the thumbs, and they stay here', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/api/')) asked.push(r.method()); });
  await page.goto('/?draw=off&language=en&seed=1#lab=ring');
  await page.waitForFunction(() => window.ring?.game.world);
  await expect(page.getByRole('button', { name: 'Load new sounds' })).toHaveCount(0);
  await page.keyboard.press('KeyG'); await page.keyboard.press('KeyV'); await page.keyboard.press('KeyB');
  await expect(panel(page)).toBeHidden();
  await expect(page.locator('.trial .on')).toContainText('no');
  expect(asked).toEqual(['GET']);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
  test('three buttons, none under a thumb, and all of the list can be hit', async ({ page }) => {
    const place = await opens(page), wrong = (): Promise<string[]> => page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('.trial button, .opinion-fingers button, .opinion button')].filter((e) => e.offsetParent), thumbs = [...document.querySelectorAll('.finger')], meets = (a: Element, b: Element): boolean => { const r = a.getBoundingClientRect(), s = b.getBoundingClientRect(); return s.left < r.right - 1 && s.right > r.left + 1 && s.top < r.bottom - 1 && s.bottom > r.top + 1; };
      return all.filter((e) => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 || [...thumbs, ...all].some((o) => o !== e && meets(e, o)); }).map((e) => { const r = e.getBoundingClientRect(); return `${e.ariaLabel ?? e.textContent} ${[r.left, r.top, r.width, r.height].map(Math.round).join()}`; });
    });
    expect(await wrong()).toEqual([]);
    await page.getByRole('button', { name: 'Thumb down' }).tap();
    await expect.poll(() => place.notes.map((n) => n.mark)).toEqual(['down']);
    expect(place.notes[0]!.about.device).toMatchObject({ by: 'touch', touch: true });
    const speak = page.getByRole('button', { name: 'Hold to talk' }), box = (await speak.boundingBox())!;
    const finger = (type: string, x = 20, y = 20): Promise<void> => speak.dispatchEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: box.x + x, clientY: box.y + y });
    await page.evaluate(() => { Element.prototype.setPointerCapture = () => {}; });
    await finger('pointerdown');
    await expect(panel(page)).toContainText('Recording');
    await page.waitForTimeout(500);
    await finger('pointerup');
    await expect.poll(() => place.voices.length).toBe(1);
    await finger('pointerdown');
    await expect(panel(page)).toContainText('Recording');
    await finger('pointerup', 200, 200);
    await expect(page.locator('.trial-says')).toHaveText('Thrown away.');
    await page.getByRole('button', { name: 'Write something' }).tap();
    await expect(page.locator('.opinion input')).toBeFocused();
    expect(await wrong()).toEqual([]);
    await page.getByRole('button', { name: 'Throw away' }).tap();
    expect(place.voices).toHaveLength(1);
    expect(place.errors).toEqual([]);
  });
});
