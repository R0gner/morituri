/**
 * Feet that stay where they stand. While somebody walks, each foot stands on the sand for a part of a step and then swings to
 * where it is needed next, in the rhythm of `walked`: a foot touches the sand every numbers.STRIDE. Who stands still or turns
 * around puts one foot after the other where it belongs. The places are kept in the space of the arena, so nothing can slide.
 */
import { MathUtils } from 'three/webgpu';
import { numbers } from '../../sim';

export interface Place { x: number; z: number; turn: number }
export interface Foot {
  x: number; z: number;                             // the ball, in the arena
  yaw: number;                                      // radians, in the arena
  up: number;                                       // metres above the sand
  heel: number;                                     // degrees
  fromX: number; fromZ: number; fromYaw: number; fromHeel: number; fromUp: number; speed: number; vx: number; vz: number; swings: boolean; since: number;
  step: number;                                     // the one it swings for
}
const foot = (): Foot => ({ x: 0, z: 0, yaw: 0, up: 0, heel: 0, fromX: 0, fromZ: 0, fromYaw: 0, fromHeel: 0, fromUp: 0, speed: 0, vx: 0, vz: 0, swings: false, since: 0, step: 0 });

/** Where the feet are while standing with the left foot in front: [right, forward, yaw in degrees], left and right */
const STANCE = [[-0.15, 0.22, 6], [0.16, -0.19, -44]] as const;
const RAD = MathUtils.DEG2RAD, { STRIDE } = numbers;
const STEP_TIME = 0.15, WALKS = 0.6, REACH = 0.72;
/** Metres: from the middle to each foot, how far a foot goes around the other leg. How quick a foot is at most, m/s, and how suddenly, m/s per second. */
const WIDE = 0.14, AROUND = 0.14, QUICK = 11.5, SPEEDS_UP = 280, TURNS_BACK = 500;
/** Seconds */
const TURNING = 0.06;
const smooth = (x: number): number => x * x * (3 - 2 * x);
const around = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export class Legs {
  readonly feet: [Foot, Foot] = [foot(), foot()];
  private x = 0;
  private z = 0;
  private walks = false;
  private still = 0;
  private dx = 0;
  private dz = 0;

  /** Both feet where they belong at once */
  reset(at: Place, stance: number): void {
    this.x = at.x;
    this.z = at.z;
    for (const side of [0, 1] as const) {
      const f = this.feet[side], [x, z, yaw] = this.standing(at, side, stance);
      Object.assign(f, { x, z, yaw, up: 0, heel: 0, swings: false });
    }
  }
  /** The feet were somewhere else in between, in a strike for example: go on from there */
  take(side: 0 | 1, x: number, z: number, yaw: number, up: number): void {
    const f = this.feet[side];
    f.x = x;
    f.z = z;
    f.yaw = yaw;
    f.up = Math.max(0, up);
    f.heel = 0;
    f.swings = false;
  }
  /** Somebody came through an edge. goesX, goesZ: how far they went by themselves. */
  private follow(at: Place, goesX: number, goesZ: number): void {
    const dx = at.x - this.x - goesX, dz = at.z - this.z - goesZ;
    if (Math.abs(dx) + Math.abs(dz) > 3) for (const f of this.feet) { f.x += dx; f.z += dz; f.fromX += dx; f.fromZ += dz; }
    this.x = at.x;
    this.z = at.z;
  }
  private standing(at: Place, side: 0 | 1, stance: number): [number, number, number] {
    // stance 1: the left foot in front, -1: the right one
    const [r, f, yaw] = stance >= 0 ? STANCE[side] : [-STANCE[1 - side as 0 | 1][0], STANCE[1 - side as 0 | 1][1], -STANCE[1 - side as 0 | 1][2]], c = Math.cos(at.turn), s = Math.sin(at.turn);
    return [at.x + r * c - f * s, at.z - r * s - f * c, at.turn + yaw * RAD];
  }

  /** vx, vz: metres per second in the arena. hip: where the hip looks, radians in the arena. */
  next(at: Place, vx: number, vz: number, walked: number, hip: number, stance: number, seconds: number): void {
    this.follow(at, vx * seconds, vz * seconds);
    const speed = Math.hypot(vx, vz);
    // Whoever turns back stands for one picture, and does not take that for standing
    this.still = speed > WALKS ? 0 : this.still + seconds;
    const walks = speed > WALKS || (this.walks && this.still < TURNING);
    // What is in the air goes on from where it is now
    if (walks !== this.walks) for (const f of this.feet) if (f.swings) Object.assign(f, { swings: false, up: Math.max(f.up, 0.021) });
    this.walks = walks;
    if (this.walks) this.walk(at, vx, vz, speed, walked / STRIDE, hip, seconds);
    else { this.stand(at, stance, seconds); this.dx = this.dz = 0; }
  }

  /**
   * Which way it goes turns within a moment, not at once: whoever turns back takes a short step first. A foot never goes quicker than
   * QUICK, so it is always somewhere between where it was and where it belongs.
   */
  private walk(at: Place, vx: number, vz: number, speed: number, phase: number, hip: number, seconds: number): void {
    // Only whoever runs forward pulls the feet up behind them. Sideways and back the steps are flat.
    const runs = Math.max(0, -Math.sin(at.turn) * vx - Math.cos(at.turn) * vz) / 5, lifted = 12 + 46 * runs;
    const soon = 1 - Math.exp(-seconds * 16);
    if (speed > WALKS) { this.dx += (vx / speed - this.dx) * soon; this.dz += (vz / speed - this.dz) * soon; }
    const { dx, dz } = this, stands = speed > 3 ? 0.36 : 0.42, reach = stands * STRIDE;
    for (const side of [0, 1] as const) {
      const f = this.feet[side], step = Math.floor((phase - side) / 2), u = (phase - side) / 2 - step, out = side ? 1 : -1, wide = WIDE * out, yaw = hip - out * 5 * RAD;
      // How far in front of the body it belongs: on the sand it stays behind, in the air it goes to where it will be needed
      const on = u < stands, ahead = reach * 0.95 + (on ? -u : 1 - u) * 2 * STRIDE, landX = at.x + wide * Math.cos(hip) + dx * ahead, landZ = at.z - wide * Math.sin(hip) + dz * ahead;
      if (on && !f.swings && f.up < 0.02 && Math.hypot(f.x - at.x, f.z - at.z) < REACH) {
        f.up = f.speed = f.vx = f.vz = 0;
        const part = u / stands;
        f.heel += ((part < 0.15 ? -12 * (1 - part / 0.15) : (18 + 28 * runs) * smooth(MathUtils.clamp((part - 0.45) / 0.55, 0, 1))) - f.heel) * (1 - Math.exp(-seconds * 45));
        continue;
      }
      // Late on the sand it only begins its next step a little earlier. Else it is one that has to come down now.
      const early = on && u < stands * 0.4;
      if (!f.swings) { f.step = early ? step - 1 : step; f.swings = true; f.since = early ? 0 : (u - stands) / (1 - stands); f.fromX = f.x; f.fromZ = f.z; f.fromYaw = f.yaw; f.fromHeel = f.heel; f.fromUp = f.up; }
      const lands = on && f.step !== step, p = lands ? 1 : MathUtils.clamp(((u - stands) / (1 - stands) - f.since) / Math.max(0.05, 1 - f.since), 0, 1), e = smooth(p) * 0.6 + p * 0.4;
      // It goes around the leg that stands
      const round = AROUND * out * Math.sin(Math.PI * p), most = Math.min(QUICK, f.speed + SPEEDS_UP * seconds) * seconds;
      const wantX = f.fromX + (landX - f.fromX) * e + round * Math.cos(hip) - f.x, wantZ = f.fromZ + (landZ - f.fromZ) * e - round * Math.sin(hip) - f.z, far = Math.hypot(wantX, wantZ);
      let part = far > most ? most / far : 1;
      if (seconds > 0) {
        // Nor does it turn back from one picture to the next
        const ax = (wantX * part) / seconds - f.vx, az = (wantZ * part) / seconds - f.vz, sudden = Math.hypot(ax, az), most2 = TURNS_BACK * seconds, k = sudden > most2 ? most2 / sudden : 1;
        f.vx += ax * k;
        f.vz += az * k;
        f.x += f.vx * seconds;
        f.z += f.vz * seconds;
        f.speed = Math.hypot(f.vx, f.vz);
        if (k < 1) part = Math.min(part, 0.99);
      }
      f.yaw = f.fromYaw + around(yaw - f.fromYaw) * smooth(p);
      // Late for the sand: it comes down when it is there
      const high = (0.035 + 0.006 * Math.min(speed, 5) + 0.12 * runs) * Math.sin(Math.PI * p ** 0.8) ** 1.2, late = far > most ? Math.min(0.08, (far - most) * 0.5) : 0, drop = seconds * 2.6;
      f.up = Math.max(high, late, f.fromUp * (1 - e), lands ? f.up - drop : 0);
      f.heel = p < 0.35 ? f.fromHeel + (lifted - f.fromHeel) * smooth(p / 0.35) : lifted + (-14 - lifted) * smooth((p - 0.35) / 0.65);
      if (lands && part === 1 && f.up < 0.004) { f.up = 0; f.swings = false; }
    }
  }

  private stand(at: Place, stance: number, seconds: number): void {
    for (const side of [0, 1] as const) {
      const f = this.feet[side], other = this.feet[1 - side as 0 | 1], [x, z, yaw] = this.standing(at, side, stance);
      if (!f.swings) {
        const away = Math.hypot(x - f.x, z - f.z), turned = Math.abs(around(yaw - f.yaw));
        const must = f.up > 0.02 || away > 0.34 || turned > 1.2, wants = away > 0.09 || turned > 0.42;
        if (must || (wants && !other.swings)) Object.assign(f, { swings: true, since: 0, fromX: f.x, fromZ: f.z, fromYaw: f.yaw, fromHeel: f.heel, fromUp: f.up });
        else { f.up = 0; f.heel *= Math.max(0, 1 - seconds * 12); continue; }
      }
      if (f.since >= 1 || f.since < 0) f.since = 0;
      f.since += seconds / STEP_TIME;
      const p = Math.min(1, f.since), e = smooth(p);
      f.x = f.fromX + (x - f.fromX) * e;
      f.z = f.fromZ + (z - f.fromZ) * e;
      f.yaw = f.fromYaw + around(yaw - f.fromYaw) * e;
      f.up = 0.06 * Math.sin(Math.PI * p) + f.fromUp * (1 - e);
      f.heel = f.fromHeel * (1 - p) + 22 * Math.sin(Math.PI * p);
      if (p >= 1) f.swings = false;
    }
  }
}
