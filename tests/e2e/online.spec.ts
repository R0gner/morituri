/** Everybody on their own device: two pages and the real server. */
import { once } from 'node:events';
import { expect, test, type Frame } from '@playwright/test';
import { openLobby, type TestLobby } from 'couchgames-sdk/playwright';
import { WebSocket } from 'ws';
import { startServer, type Running } from '../../server/server';
import type { Line } from '../../src/line';
import type { Lobby } from '../../src/lobby';
import { rulesNow } from '../../tools/rules.mjs';

let server: Running;
const start = (at = 0): Promise<Running> => startServer({ at, build: 'test', version: rulesNow(), origins: null, page: `dist-test/${process.env['MORITURI_PORT']}` });
test.beforeEach(async () => { server = await start(); });
test.afterEach(() => server.close());

type Win = Window & { morituri: { line: Line } };
const state = (f: Frame): Promise<string> => f.evaluate(() => window.morituri.flow.state);
/** The lobby of the tests holds phones upright */
const turn = (lobby: TestLobby, name: string): Promise<void> => lobby.page(name).setViewportSize({ width: 915, height: 412 });
/** Ada holds the key until it begins */
async function begin(lobby: TestLobby, ada: Frame): Promise<void> {
  const { keyboard } = lobby.page('Ada');
  await keyboard.down('Enter');
  await expect.poll(() => state(ada)).toBe('fight');
  await keyboard.up('Enter');
}
/** What is sure on this device: which tick, who fights, where */
const sure = (f: Frame): Promise<{ tick: number; people: string[]; x: Record<string, number>; differed: number }> => f.evaluate(() => {
  const { client } = (window as unknown as Win).morituri.line, { world, tick } = client.sure;
  return { tick, people: world?.fighters.map((o) => o.person) ?? [], x: Object.fromEntries(world?.fighters.map((o) => [o.person, o.x]) ?? []), differed: client.counts.differed };
});

test('two devices: the same fight, a line that breaks, somebody who comes late, the end for all', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/?draw=off`, mode: 'own', shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'keyboard' }] });
  try {
    const ada = await lobby.frame('Ada'), ben = await lobby.frame('Ben'), ids = ['Ada', 'Ben'].map((n) => lobby.idOf(n));
    await expect(lobby.game('Ada').getByText('Ben')).toBeVisible();
    await begin(lobby, ada);
    for (const f of [ada, ben]) await expect.poll(() => state(f)).toBe('fight');
    for (const f of [ada, ben]) expect((await sure(f)).people).toEqual(expect.arrayContaining(ids));
    // Whoever has begun it counts, the other one as soon as they do something
    const playing = async (): Promise<unknown> => JSON.parse(await (await fetch(`http://localhost:${server.port}/healthz`)).text());
    await expect.poll(playing).toMatchObject({ build: 'test', playing: 1 });

    // What Ben presses is seen at Ada's
    await expect.poll(() => ada.evaluate(() => window.morituri.game.world!.phase)).toBe('fight');
    const before = (await sure(ada)).x[ids[1]!]!;
    await lobby.page('Ben').keyboard.down('KeyD');
    await expect.poll(async () => Math.abs((await sure(ada)).x[ids[1]!]! - before)).toBeGreaterThan(0.2); // see below: a wall may be 0.3 m away
    await lobby.page('Ben').keyboard.up('KeyD');
    await expect.poll(playing).toMatchObject({ playing: 2 });

    // A menu stops nobody
    await lobby.page('Ada').keyboard.press('Escape');
    await expect(lobby.game('Ada').getByRole('heading', { name: 'Pause' })).toBeVisible();
    const { tick } = await sure(ada);
    await expect.poll(async () => (await sure(ada)).tick).toBeGreaterThan(tick + 30);
    await lobby.page('Ada').keyboard.press('Escape');

    // The page is loaded again: the same place
    await lobby.reload('Ben');
    const again = await lobby.frame('Ben');
    await expect.poll(() => again.evaluate(() => window.morituri?.flow.state)).toBe('fight');
    expect((await sure(again)).people).toContain(ids[1]);

    // Somebody comes in the middle of it
    expect(await lobby.join({ name: 'Cem', input: 'keyboard' })).toBe(true);
    const cem = await lobby.frame('Cem');
    await expect.poll(() => cem.evaluate(() => window.morituri?.flow.state)).toBe('fight');
    await expect(lobby.game('Ada').locator('.why')).toHaveText('CemNächste Runde');

    expect([(await sure(ada)).differed, (await sure(again)).differed]).toEqual([0, 0]);
    // The end of it is the end for all
    await lobby.page('Ada').keyboard.press('Escape');
    await lobby.game('Ada').getByRole('button', { name: 'Spiel beenden' }).click();
    for (const f of [ada, again, cem]) await expect.poll(() => state(f)).toBe('menu');
    lobby.check();
  } finally { await lobby.close(); }
});

test('the server is gone and comes back: it says so, and the next match is played', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/?draw=off`, mode: 'own', shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'keyboard' }] });
  try {
    const ada = await lobby.frame('Ada'), { port } = server;
    await begin(lobby, ada);
    await server.close();
    await expect(lobby.game('Ada').getByText('Verbindung weg, neuer Versuch')).toBeVisible();
    server = await start(port);
    await expect.poll(() => state(ada)).toBe('menu');
    await expect(lobby.game('Ada').getByText('Verbindung weg, neuer Versuch')).toBeHidden();
    await begin(lobby, ada);
  } finally { await lobby.close(); }
});

test('two at one device, and somebody with fingers', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/?draw=off`, mode: 'own', shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Cem', input: 'controller', with: 'Ada' }, { name: 'Ben', input: 'touch' }] });
  try {
    const ada = await lobby.frame('Ada'), ben = await lobby.frame('Ben'), cem = lobby.idOf('Cem');
    await turn(lobby, 'Ben');
    await lobby.game('Ben').getByRole('button', { name: 'Kämpfen' }).tap();
    for (const f of [ada, ben]) await expect.poll(() => state(f)).toBe('fight');
    await expect.poll(() => ben.evaluate(() => window.morituri.game.world!.phase)).toBe('fight');
    const before = (await sure(ben)).x[cem]!;
    lobby.hold('Cem', { left: [1, 0] });
    // The arena is by chance, and in the Cross a wall may be 0.3 m away
    await expect.poll(async () => Math.abs((await sure(ben)).x[cem]! - before)).toBeGreaterThan(0.2);
    // Only whoever plays with fingers has buttons on the picture
    await expect(lobby.game('Ben').locator('.finger.roll')).toBeVisible();
    await expect(lobby.game('Ada').locator('.finger.roll')).toHaveCount(0);
    lobby.check();
  } finally { await lobby.close(); }
});

test('somebody still chooses a figure on the phone that is their controller: both devices wait, the server does not know them yet', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/?draw=off`, mode: 'own', shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Cem', input: 'controller', with: 'Ada', choosing: true }, { name: 'Ben', input: 'touch' }] });
  try {
    const ada = await lobby.frame('Ada'), ben = await lobby.frame('Ben'), cem = lobby.idOf('Cem');
    await turn(lobby, 'Ben');
    for (const name of ['Ada', 'Ben']) await expect(lobby.game(name).locator('[data-go=fight]')).toHaveText('Warte auf Cem');
    expect(await ada.evaluate(() => (window as unknown as Win).morituri.line.client.members.length)).toBe(2);
    await lobby.game('Ben').locator('[data-go=fight]').tap();
    lobby.choosing('Cem', false);
    await expect.poll(() => ben.evaluate(() => (window as unknown as Win).morituri.line.client.members.length)).toBe(3);
    expect(await state(ben)).toBe('menu');
    await lobby.game('Ben').locator('[data-go=fight]').tap();
    for (const f of [ada, ben]) await expect.poll(() => state(f)).toBe('fight');
    expect((await sure(ben)).people).toContain(cem);
    lobby.check();
  } finally { await lobby.close(); }
});

test('the same person on a second page: the first one says so, stops, and gets the place back when it is asked for', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/?draw=off`, mode: 'own', shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'keyboard' }] });
  try {
    const ada = await lobby.frame('Ada'), game = lobby.game('Ada'), id = lobby.idOf('Ada');
    await begin(lobby, ada);
    // What another page of hers would say
    const hi = await ada.evaluate(() => {
      const { start, seats, group } = ((window as unknown as Win).morituri.line as unknown as { table: { lobby: Lobby } }).table.lobby;
      return { room: start.visit, seats: seats.map((s) => ({ id: s.person, key: s.key, name: 'Ada', color: '#d8372f' })), group: { revision: group.revision, people: group.people.map((p) => p.id) } };
    });
    const other = new WebSocket(`ws://localhost:${server.port}/ws`, { origin: `http://localhost:${server.port}` }), said: string[] = [];
    other.on('message', (m) => { const o = JSON.parse(String(m)) as { t: string; why?: string }; if (o.why) said.push(o.why); });
    await once(other, 'open');
    other.send(JSON.stringify({ t: 'hi', version: rulesNow(), ...hi }));
    await expect(game.getByText('Du spielst auf einer anderen Seite')).toBeVisible();
    // It does not fight for the place by itself, also not when the lobby has something new
    lobby.makeHost('Ben');
    await lobby.page('Ada').waitForTimeout(1500);
    expect(said).toEqual([]);
    await lobby.page('Ada').keyboard.press('Enter');
    await expect(game.getByText('Du spielst auf einer anderen Seite')).toBeHidden();
    await expect.poll(() => said).toEqual(['moved']);
    await expect.poll(() => state(ada)).toBe('fight');
    const { tick } = await sure(ada);
    await expect.poll(async () => (await sure(ada)).tick).toBeGreaterThan(tick + 30);
    expect((await sure(ada)).people).toContain(id);
    other.terminate();
    lobby.check();
  } finally { await lobby.close(); }
});

test('the mouse aims on both devices, each its own, and the guess about it was right', async ({ browser }) => {
  const lobby = await openLobby(browser, { game: `http://localhost:${server.port}/?draw=off&measure=on`, mode: 'own', shared: 'de', people: [{ name: 'Ada', input: 'keyboard' }, { name: 'Ben', input: 'keyboard' }] });
  try {
    const ada = await lobby.frame('Ada'), ben = await lobby.frame('Ben');
    await expect(lobby.game('Ada').getByText('Ben')).toBeVisible();
    await begin(lobby, ada);
    for (const f of [ada, ben]) await expect.poll(() => f.evaluate(() => window.morituri.game.world?.phase)).toBe('fight');
    /** Who looks where, in quarters of a circle from the right, as this device is sure of it */
    const looks = (f: Frame, name: string): Promise<number> => f.evaluate((id) => {
      const { world } = (window as unknown as Win).morituri.line.client.sure, { angle } = world!.fighters.find((o) => o.person === id)!;
      return (Math.round(angle / (Math.PI / 2)) + 4) % 4;
    }, lobby.idOf(name));
    const wanted: number[] = [];
    for (const [name, frame] of [['Ada', ada], ['Ben', ben]] as const) {
      const box = (await (await frame.frameElement()).boundingBox())!, { mouse } = lobby.page(name);
      // To the side where there is more room: beside the arena the frame ends
      const at = await frame.evaluate((id) => {
        const { fighters, arena } = window.morituri.game.world!, { x, y } = fighters.find((o) => o.person === id)!, right = x < arena.width / 2;
        const pixel = (window.morituri as unknown as { measure: { spot(x: number, y: number, h: number): { x: number; y: number } } }).measure.spot(x + (right ? 3 : -3), y, 1);
        return { ...pixel, right, inside: pixel.x > 0 && pixel.y > 0 && pixel.x < innerWidth && pixel.y < innerHeight };
      }, lobby.idOf(name));
      expect(at.inside).toBe(true);
      wanted.push(at.right ? 0 : 2);
      await mouse.move(box.x + at.x - 60, box.y + at.y);
      await mouse.move(box.x + at.x, box.y + at.y, { steps: 5 });
      await expect.poll(() => frame.evaluate(() => document.documentElement.classList.contains('aims'))).toBe(true);
    }
    for (const f of [ada, ben]) await expect.poll(async () => [await looks(f, 'Ada'), await looks(f, 'Ben')]).toEqual(wanted);
    expect([(await sure(ada)).differed, (await sure(ben)).differed]).toEqual([0, 0]);
  } finally { await lobby.close(); }
});
