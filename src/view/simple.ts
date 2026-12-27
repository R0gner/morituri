/**
 * A stand-in: a gladiator of simple shapes, until the real one (`fighter/`, #4) is there. Drawn with the pen, so edges take care
 * of themselves.
 */
import { BoxGeometry, CapsuleGeometry, Color, CylinderGeometry, MathUtils, Matrix4, SphereGeometry, TorusGeometry, Vector3 } from 'three/webgpu';
import { numbers, strikeOf, WEAPONS, type Fighter, type WeaponKind } from '../sim';
import { ownShape, shape } from './models';
import type { Pen } from './pen';
import { slotOf } from './things';

const isShield = (kind: WeaponKind): boolean => !!WEAPONS[kind].shield;

const body = () => ownShape('body', () => shape(
  [new CylinderGeometry(0.23, 0.17, 0.5, 12).scale(1, 1, 0.68).translate(0, 1.27, 0), 'skin'],
  [new CylinderGeometry(0.17, 0.3, 0.38, 14).scale(1, 1, 0.85).translate(0, 0.86, 0), 'team'], [new CylinderGeometry(0.185, 0.185, 0.08, 12).scale(1, 1, 0.8).translate(0, 1.05, 0), 'leather'],
  [new SphereGeometry(0.15, 10, 7).scale(1.1, 0.75, 1).translate(-0.27, 1.5, 0), 'team'], [new SphereGeometry(0.15, 10, 7).scale(1.1, 0.75, 1).translate(0.27, 1.5, 0), 'team'],
  [new SphereGeometry(0.12, 12, 9).scale(0.92, 1.1, 1.05).translate(0, 1.72, -0.03), 'skin'], [new SphereGeometry(0.124, 12, 6, 0, 7, 0, 1.5).translate(0, 1.745, -0.01), 'hair'],
  [new TorusGeometry(0.118, 0.022, 6, 14).rotateX(Math.PI / 2).translate(0, 1.75, -0.02), 'team'],
));
const leg = () => ownShape('leg', () => shape([new CapsuleGeometry(0.075, 0.68, 3, 8).translate(0, -0.42, 0), 'skin'], [new BoxGeometry(0.12, 0.09, 0.28).translate(0, -0.82, -0.05), 'leather']));
/** One metre long, along +Y */
const arm = () => ownShape('arm', () => shape([new CylinderGeometry(0.062, 0.055, 0.55, 8).translate(0, 0.28, 0), 'skin'], [new CylinderGeometry(0.06, 0.055, 0.35, 8).translate(0, 0.72, 0), 'leather'], [new SphereGeometry(0.075, 8, 6).scale(1, 0.8, 1).translate(0, 0.96, 0), 'skin']));

const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), HAND = new Vector3(), SHOULDER = new Vector3();
const root = new Matrix4(), part = new Matrix4(), tilt = new Matrix4();
/** The grip at `at`, the point along `to`, the edge as near to `edge` as possible */
function grip(out: Matrix4, at: Vector3, to: Vector3, edge: Vector3): Matrix4 {
  Y.copy(to).normalize();
  Z.crossVectors(edge, Y).normalize();
  X.crossVectors(Y, Z);
  return out.makeBasis(X, Y, Z).setPosition(at);
}
/** From 0 to 1 between two times */
const during = (t: number, from: number, long: number): number => MathUtils.clamp((t - from) / long, 0, 1);
/** Where the arm is, as the angle to the right of straight ahead, and how far it is stretched */
function arms(f: Fighter, side: 0 | 1): { turn: number; far: number } {
  const kind = f.holds[side], right = side ? 1 : -1, rest = { turn: 0.55 * right, far: 0.42 };
  if (f.hand !== side && !(kind && WEAPONS[kind].hands === 2)) return rest;
  if (f.state === 'raise') return { turn: 0.12 * right, far: 0.55 };
  if (f.state === 'throw') return f.phase === 'windup' ? { turn: 2.2 * right, far: 0.5 } : { turn: 0.1, far: 0.7 };
  if (f.state === 'pin') return { turn: 0.15 * right, far: f.time < f.lasts - 0.2 ? 0.7 : 0.2 };
  if (f.state !== 'strike') return rest;
  const { windup, active, recover, arc } = strikeOf(kind), wide = arc > 1.3, way = f.combo % 2 ? -right : right;
  const back = during(f.time, 0, windup), hit = during(f.time, windup, active), after = during(f.time, windup + active, recover), home = after * after * (3 - 2 * after);
  if (!wide) return { turn: MathUtils.lerp(rest.turn, 0, Math.min(back * 2, 1)) * (1 - home) + rest.turn * home, far: MathUtils.lerp(0.42 - back * 0.3 + hit * 0.85, rest.far, home) };
  const swing = (arc / 2 + 0.35) * way;
  return { turn: MathUtils.lerp(MathUtils.lerp(rest.turn, swing, back) - 2 * swing * hit, rest.turn, home), far: 0.42 + 0.33 * hit * (1 - home) };
}

export interface Pose { x: number; z: number; turn: number; rise: number }

export class SimpleFigure {
  /** Where the grips are now, for trails */
  readonly hands: [Matrix4, Matrix4] = [new Matrix4(), new Matrix4()];
  private fallen = 0;
  constructor(private readonly color: Color) {}

  draw(f: Fighter, pose: Pose, seconds: number, pen: Pen): void {
    const lies = f.state === 'down' || f.state === 'pinned' || f.state === 'dead', up = f.state === 'getup' ? 1 - during(f.time, 0, f.lasts) : 0;
    this.fallen = lies ? Math.min(1, this.fallen + seconds * 5) : Math.min(this.fallen, up);
    root.makeRotationY(pose.turn).setPosition(pose.x, pose.rise, pose.z);
    if (this.fallen > 0) root.multiply(tilt.makeRotationX(this.fallen * Math.PI / 2).setPosition(0, 0.2 * this.fallen, 0)).multiply(tilt.makeTranslation(0, -0.95 * this.fallen, 0));
    if (f.state === 'roll') root.multiply(tilt.makeRotationX(-Math.PI * 2 * during(f.time, 0, numbers.ROLL.time)).setPosition(0, 0.45, 0)).multiply(tilt.makeScale(1, 0.62, 1)).multiply(tilt.makeTranslation(0, -0.9, 0));
    if (f.state === 'stagger') root.multiply(tilt.makeRotationX(0.28 * Math.sin(during(f.time, 0, f.lasts || 0.2) * Math.PI)));
    if (f.state === 'pin') root.multiply(tilt.makeTranslation(0, -0.35, 0.15));
    pen.draw(body(), root, this.color);

    const speed = Math.hypot(f.vx, f.vy), way = Math.atan2(f.vy, f.vx) - f.angle, walk = lies || f.state === 'roll' ? 0 : Math.min(1, speed / 4), swing = Math.sin((f.walked / numbers.STRIDE) * Math.PI) * walk * 0.75;
    for (const side of [-1, 1]) pen.draw(leg(), part.copy(root).multiply(tilt.makeRotationX(Math.cos(way) * swing * side)).multiply(REST.makeTranslation(side * 0.11, 0.87, 0)).multiply(tilt.makeRotationZ(side * 0.06 - Math.sin(way) * swing * side * 0.6)));
    for (const side of [0, 1] as const) this.arm(f, side, pen, lies);
  }

  private arm(f: Fighter, side: 0 | 1, pen: Pen, lies: boolean): void {
    const right = side ? 1 : -1, kind = f.holds[side], two = !!kind && WEAPONS[kind].hands === 2, main = two ? this.leading(f) : side, { turn, far } = arms(f, two ? main : side);
    SHOULDER.set(right * 0.27, 1.47, 0);
    const out = far + 0.12, spread = lies ? 1.1 * right : turn, hand = this.hands[side];
    HAND.set(Math.sin(spread) * out + right * 0.12, lies ? 1.35 : 1.12, -Math.cos(spread) * out);
    if (two && side !== main) HAND.copy(LAST).addScaledVector(LASTWAY, -0.35);
    pen.draw(arm(), grip(part, SHOULDER, Z2.subVectors(HAND, SHOULDER), RIGHT).premultiply(root).multiply(tilt.makeScale(1, SHOULDER.distanceTo(HAND), 1)));
    const flat = kind && isShield(kind);
    WAY.set(Math.sin(turn), flat ? 0 : 0.12, -Math.cos(turn));
    if (two && side === main) { LAST.copy(HAND); LASTWAY.copy(WAY); }
    if (flat) grip(hand, HAND, UP, X2.set(Math.cos(turn), 0, Math.sin(turn))).premultiply(root);
    else grip(hand, HAND, WAY, X2.set(-Math.cos(turn), 0, -Math.sin(turn))).premultiply(root);
    if (kind && (!two || side === main)) pen.draw(slotOf(kind), hand, this.color);
  }
  private leading(f: Fighter): 0 | 1 { return f.holds[0] && WEAPONS[f.holds[0]].hands === 2 ? 0 : 1; }
}
const LAST = new Vector3(), LASTWAY = new Vector3(), WAY = new Vector3(), Z2 = new Vector3(), X2 = new Vector3(), REST = new Matrix4();
const RIGHT = new Vector3(1, 0, 0), UP = new Vector3(0, 1, 0);

