/** What is thrown and kills is in the body, seen from above and where the rules know it. What does not kill jumps off. */
import { Vector3 } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { thrownAt, type Named } from '../../../../src/view/fighter/lab';
import { BODY } from '../../../../src/view/fighter/shapes';
import { SHAPES } from '../../../../src/view/things/kinds';
import { follow, from, THROWN } from '../../../../tools/thrown';

vi.mock('../../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

describe('what kills stays in the body', () => {
  it.each(THROWN.map((one) => [one.id, one] as const))('%s', (_, one) => {
    const r = follow(one);
    expect(r.kills).toBe(true);
    expect(r.late, 'seconds until it is in').toBeLessThan(0.075);
    expect(r.least, 'its end is in the trunk').toBeGreaterThan(0.06);
    expect(r.out, 'it does not go through').toBeLessThan(0.2);
    expect(r.seen, 'seen from above').toBeGreaterThan(0.25);
    expect(r.steep, 'at a slant').toBeGreaterThan(24);
    expect(r.steep, 'at a slant').toBeLessThan(55);
    // The handle of an axe stands across, so it leans to its own side of the body
    expect(r.far, 'from the place of the rules').toBeLessThan(r.kind === 'axe' ? 0.6 : 0.32);
    expect(r.turns, 'degrees in one step').toBeLessThan(16);
    expect(r.limb, 'its handle in arms and legs').toBeLessThan(0.08);
    expect(r.sand, 'in the sand').toBeLessThan(0.04);
  });
});

describe('what does not kill', () => {
  it.each(['stone', 'roundShield', 'largeShield'] as const)('%s reaches the skin and jumps back', (kind) => {
    const { what } = thrownAt('sword', 0, true, 3.4), { tip } = SHAPES[kind], p = new Vector3(), gaps: number[] = [];
    const r = follow({ id: kind, title: kind, length: 2, what: { ...what, holds: [null, kind] } } as unknown as Named, (since, weapon) => {
      if (since < 0 || since > 0.5 || !weapon) return;
      if (kind === 'stone') gaps.push(Math.min(...BODY.map((s) => from(p.setFromMatrixPosition(weapon), s))) - tip);
      else gaps.push(Math.min(...Array.from({ length: 16 }, (_, i) => Math.min(...BODY.map((s) => from(p.set(Math.cos(i * Math.PI / 8) * tip, Math.sin(i * Math.PI / 8) * tip, 0).applyMatrix4(weapon), s))))));
    });
    expect(r.kills).toBe(false);
    expect(gaps[0], 'at the skin').toBeLessThan(0.05);
    expect(Math.min(...gaps), 'not in the body').toBeGreaterThan(-0.05);
    expect(Math.max(...gaps.slice(0, 12)), 'and off it').toBeGreaterThan(0.3);
  });
});
