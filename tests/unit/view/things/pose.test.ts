import { Matrix4, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { WEAPON_KINDS, WEAPONS, type WeaponKind } from '../../../../src/sim';
import { isShield, SHAPES } from '../../../../src/view/things/kinds';
import { falling, lying, matrixOf, tremble, type Pose } from '../../../../src/view/things/pose';

const pose = (more: Partial<Pose> = {}): Pose => ({ x: 0, y: 1.2, z: 0, angle: 0, pitch: 0, roll: 0, pivot: 0, ...more });
const at = (kind: WeaponKind, p: Pose, x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(matrixOf(kind, p, new Matrix4()));
const near = (v: Vector3, x: number, y: number, z: number): void => { v.toArray().forEach((n, i) => expect(n).toBeCloseTo([x, y, z][i]!, 5)); };

describe('how a thing is turned', () => {
  it('points along the angle of the rules', () => {
    near(at('sword', pose(), 0, 1, 0), 1, 1.2, 0);
    near(at('sword', pose({ angle: Math.PI / 2 }), 0, 1, 0), 0, 1.2, 1);
    near(at('roundShield', pose({ angle: Math.PI / 2 }), 0, 1, 0), 0, 1.2, 1);
  });
  it('has the edge ahead of its turn, clockwise as seen from above', () => near(at('axe', pose(), 1, 0, 0), 0, 1.2, 1));
  it('shows the face of a shield upwards', () => near(at('largeShield', pose(), 0, 0, -1), 0, 2.2, 0));
  it('lowers the point with pitch and the edge with roll', () => {
    expect(at('spear', pose({ pitch: 0.3 }), 0, 1, 0).y).toBeLessThan(1.2);
    expect(at('axe', pose({ roll: 0.3 }), 1, 0, 0).y).toBeLessThan(1.2);
  });
  it('turns around its pivot', () => near(at('sword', pose({ angle: 1, pivot: 0.3 }), 0, 0.3, 0), 0, 1.2, 0));
});

describe('what kills with its blade only', () => {
  it('has the blade in the half in front of the pivot, where the rules look', () => {
    for (const kind of WEAPON_KINDS.filter((k) => WEAPONS[k].throw.way === 'turning')) {
      expect(SHAPES[kind].tip - SHAPES[kind].pivot, kind).toBeCloseTo(SHAPES[kind].pivot - SHAPES[kind].pommel);
      expect(SHAPES[kind].blade + 0.2, kind).toBeGreaterThan(SHAPES[kind].pivot);
    }
  });
});

describe('on the ground', () => {
  it('lets a stone fall on as it was turned when it stopped', () => {
    const flew = { pitch: 1.1, roll: -2.3 }, p = falling('stone', 5, 1.2, 1, pose(), flew);
    expect(p.pitch).toBeCloseTo(flew.pitch, 5);
    expect(Math.sin((p.roll - flew.roll) / 2)).toBeCloseTo(0, 5);
  });
  it('stays in the sand and close to it, however it lies', () => {
    for (const kind of WEAPON_KINDS) for (let id = 0; id < 60; id++) {
      const p = lying(kind, id, pose({ angle: id })), { tip, pommel } = SHAPES[kind];
      for (const end of [tip, pommel]) {
        const { y } = at(kind, p, 0, end, 0);
        expect(y, kind).toBeGreaterThan(-0.06);
        expect(y, kind).toBeLessThan(isShield(kind) || kind === 'stone' ? 0.21 : 0.1);
      }
    }
  });
  it('ends its fall exactly as it lies', () => {
    for (const kind of WEAPON_KINDS) {
      const lies = matrixOf(kind, lying(kind, 5, pose()), new Matrix4()).elements, fell = matrixOf(kind, falling(kind, 5, 0, 0, pose()), new Matrix4()).elements;
      fell.forEach((n, i) => expect(n, kind).toBeCloseTo(lies[i]!, 5));
    }
  });
  it('begins its fall as it flew', () => {
    const p = falling('sword', 5, 1.2, 1, pose());
    expect(p.pivot).toBeCloseTo(SHAPES.sword.pivot);
    near(at('sword', p, 0, SHAPES.sword.pivot, 0), 0, 1.2 + SHAPES.sword.lift, 0);
  });
});

it('trembles only for a moment', () => {
  expect(Math.abs(tremble(0.02))).toBeGreaterThan(0.05);
  expect(Math.abs(tremble(0.5))).toBeLessThan(0.01);
  expect(tremble(2)).toBe(0);
});
