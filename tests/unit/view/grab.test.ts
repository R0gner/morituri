import { Color } from 'three/webgpu';
import { expect, test } from 'vitest';
import type { Quads } from '../../../src/view/quads';
import { grabs, showGrabs } from '../../../src/view/grab';
import { fight, lay } from '../sim/help';

test('what an empty hand would take is marked, for people only, with a dot for each hand it needs', () => {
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
  // The one with a sword in one hand has another one free
  expect(grabs(world, people).map(({ who, thing }) => [who.id, thing.x])).toEqual([[0, 5.8], [1, 5.8]]);
  world.fighters[1]!.x = 10;
  const one = count();
  world.things[0]!.kind = 'halberd';
  expect(count()).toBeGreaterThan(one);
  world.fighters[0]!.holds = ['sword', 'axe'];
  expect(count()).toBe(0);
});
