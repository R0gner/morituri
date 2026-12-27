import { expect, test } from 'vitest';
import { botInput, createBrain, stepWorld } from '../../../src/sim';
import { playBots, start } from './many';

test('the same seed twice is exactly the same round', () => {
  for (let seed = 0; seed < 10; seed++) {
    const [a, b] = [start(8, seed), start(8, seed)];
    playBots(a, seed);
    playBots(b, seed);
    expect(a).toEqual(b);
  }
});

test('bots never change the world, and nothing in it is anything but plain data', () => {
  const world = start(8, 3), brain = createBrain('hard', 1);
  for (let i = 0; i < 1200; i++) stepWorld(world, []);
  const before = JSON.stringify(world);
  for (const f of world.fighters) botInput(world, f.id, brain);
  expect(JSON.stringify(world)).toBe(before);
  expect(JSON.parse(before)).toEqual(world);
});

test('a round of eight takes little time', () => {
  for (let seed = 0; seed < 10; seed++) playBots(start(8, seed), seed, false);
  const before = process.cpuUsage().user;
  for (let seed = 10; seed < 30; seed++) playBots(start(8, seed), seed, false);
  // Under 50 ms is the aim, about 20 at home. GitHub is slower, and others work beside it.
  expect((process.cpuUsage().user - before) / 1000 / 20).toBeLessThan(150);
});
