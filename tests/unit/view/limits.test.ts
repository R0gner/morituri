/** The limits of a person, tried with arms that everybody knows how to hold. All of the right side, and mirrored of the left one. */
import { Quaternion, Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { at, frame } from '../../../src/view/fighter/bones';
import { armOver, neckOver } from '../../../src/view/fighter/limits';
import { turned } from '../../../src/view/fighter/bones';

type Three = readonly [number, number, number];
/** [right, forward, up]: where the upper arm and the lower one point, and the thumb */
function arm(side: 0 | 1, upper: Three, lower: Three, thumb: Three): ReturnType<typeof armOver> {
  const m = side ? 1 : -1, v = (t: Three): Vector3 => at(t[0] * m, t[1], t[2]).normalize(), u = v(upper), l = v(lower), hinge = u.clone().cross(l).normalize().multiplyScalar(1), out = new Vector3(m, 0, 0);
  const turn = (along: Vector3, side2: Vector3, was: Vector3): Quaternion => new Quaternion().setFromRotationMatrix(frame(along, side2).multiply(frame(out, was).transpose()));
  return armOver(side, new Quaternion(), turn(u, hinge, new Vector3(0, m, 0)), turn(l, hinge, new Vector3(0, m, 0)), turn(l, v(thumb), new Vector3(0, 0, -1)));
}
const sum = ({ over }: ReturnType<typeof armOver>): number => Object.values(over).reduce((a, b) => a + b, 0);
const FINE: Readonly<Record<string, readonly [Three, Three, Three]>> = {
  'a cup in front': [[0.1, 0.1, -1], [0, 1, 0], [0, 0, 1]], 'a waiter': [[0.05, 0.2, -1], [0.2, 1, 0.1], [1, -0.2, 0.2]], 'hands up': [[1, 0, 0], [0, 0, 1], [-1, 0, 0]], 'a boxer': [[0.2, 0.8, -0.6], [-0.2, 0.3, 1], [0.3, -1, 0.3]],
  'the hand at the neck behind': [[0.5, 0.3, 1], [-0.5, -0.8, -0.3], [0.2, 0.3, -1]], 'both arms up with a bar': [[0.4, 0.2, 1], [-0.1, 0, 1], [-1, 0, 0]], 'hand on the hip': [[0.8, -0.3, -1], [-0.8, 0.4, -0.5], [0, 0.8, 0.6]],
  'hand on the other shoulder': [[-0.4, 0.8, -0.3], [-0.8, -0.3, 0.5], [0.3, 0.2, 1]],
};
const HURTS: Readonly<Record<string, readonly [Three, Three, Three]>> = {
  'the upper arm across the face': [[-0.9, 0.4, 0.4], [-0.5, 0.6, 0.6], [0, 0, 1]], 'behind the back at the height of the shoulder': [[0.2, -1, 0], [1, 0, 0], [0, 0, 1]], 'arm up, elbow behind, hand in front': [[0.2, 0, 1], [0, 1, 0], [0, 0, 1]],
  'arm forward, the hand goes out at the elbow': [[0, 1, 0], [1, 0, 0], [0, 0, 1]], 'an elbow the wrong way at the side': [[0.1, 0, -1], [0.3, -1, 0], [0, 0, 1]],
};
test.each([0, 1] as const)('side %i: what everybody can do is fine, what nobody can is not', (side) => {
  for (const [name, [u, l, t]] of Object.entries(FINE)) { const seen = arm(side, u, l, t); expect(sum(seen), `${name} ${JSON.stringify(seen)}`).toBeLessThan(1); }
  for (const [name, [u, l, t]] of Object.entries(HURTS)) { const seen = arm(side, u, l, t); expect(sum(seen), `${name} ${JSON.stringify(seen)}`).toBeGreaterThan(15); }
});
test('a head looks over the shoulder and not over the back', () => {
  const none = new Quaternion(), over = (yaw: number, pitch = 0, roll = 0): number => Object.values(neckOver(none, turned(yaw, pitch, roll))).reduce((a, b) => a + b, 0);
  for (const fine of [over(70), over(-70), over(0, 50), over(0, -60), over(20, 10, 30)]) expect(fine).toBeLessThan(0.01);
  for (const hurts of [over(100), over(0, 80), over(0, -85), over(0, 0, 60)]) expect(hurts).toBeGreaterThan(10);
});
