import { Color } from 'three/webgpu';
import { expect, test } from 'vitest';
import type { Quads } from '../../../src/view/quads';
import { grabs, showGrabs } from '../../../src/view/grab';
import { fight, lay } from '../sim/help';

test('what the button would take is marked, for people only, with a dot for each hand it needs, and with a broken ring if it has to be held', () => {
  const world = fight([{ x: 5 }, { x: 6.5, right: 'sword' }, { x: 15 }]), colors = world.fighters.map(() => new Color('#2f6fd8'));
  const people = world.fighters.map((f, i) => ({ id: f.person, bot: i === 2 }));
  const count = (): number => {
    let n = 0;
    const paper = { strip() { n++; } } as unknown as Quads;
    showGrabs(world, people, colors, { ground: paper, above: paper });
    return n;
  };
  expect(count()).toBe(0);
  lay(world, 'sword', 5.8);
  lay(world, 'sword', 15.5);
  expect(grabs(world, people).map(({ who, thing, swap }) => [who.id, thing.x, swap])).toEqual([[0, 5.8, false]]);
  const whole = count();
  world.fighters[0]!.holds = [null, 'axe'];
  expect(grabs(world, people).map(({ who, thing, swap }) => [who.id, thing.x, swap])).toEqual([[0, 5.8, true]]);
  expect(count()).not.toBe(whole);
  world.fighters[0]!.holds = [null, null];
  world.fighters[1]!.x = 10;
  const one = count();
  world.things[0]!.kind = 'halberd';
  expect(count()).toBeGreaterThan(one);
  world.things[0]!.kind = 'sword';
  world.fighters[0]!.holds = ['roundShield', 'sword'];
  expect(count()).toBe(0);
});
