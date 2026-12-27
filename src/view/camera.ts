/**
 * Hangs straight above the middle. After the last kill it rides down to the two, circles them, and rides back up: one movement,
 * always from one and the same formula, so there is no cut anywhere.
 */
import { MathUtils, Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Arena } from '../sim';
import { isOpen } from './arenas/edges';

/** Narrow and high up, so that nobody leans at the edges */
const ANGLE = 16, CLOSE_ANGLE = 32;
/** So much is seen beyond the edge: the wall and one row of people, or next to nothing where it is open */
export const MARGIN = { walled: 0.75, open: 0.25 };
export const RIDE = { down: 0.5, up: 0.55 };
const CLOSE = { far: 5.2, high: 0.2, aim: 1.05, turn: 0.42 };

const half = (degrees: number): number => Math.tan((degrees * Math.PI) / 360);
const smooth = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** How high it hangs, so that all of the arena fits */
export function heightFor(arena: Arena, aspect: number): number {
  const beside = isOpen(arena, 'y') ? MARGIN.open : MARGIN.walled, above = isOpen(arena, 'x') ? MARGIN.open : MARGIN.walled;
  return Math.max(arena.height + above * 2, (arena.width + beside * 2) / aspect) / 2 / half(ANGLE);
}

export interface Shot { x: number; z: number; round: number }

export class Eye {
  readonly camera = new PerspectiveCamera(ANGLE, 1, 1, 200);
  /** 0: above, 1: down there */
  close = 0;
  private shot: Shot = { x: 0, z: 0, round: 0 };
  private going = false;
  private since = 0;
  private shaking = 0;
  private time = 0;
  private high = 40;
  private readonly at = new Vector3();
  private readonly up = new Vector3();
  private readonly aim = new Vector3();
  private readonly look = new Matrix4();

  fit(arena: Arena, width: number, height: number): void {
    this.camera.aspect = width / height;
    this.high = heightFor(arena, this.camera.aspect);
  }
  /** Rides down to this place. round: from which side it looks at last. */
  ride(shot: Shot): void { this.shot = shot; this.going = true; this.since = 0; }
  back(): void { this.going = false; }
  shake(much: number): void { this.shaking = Math.min(1, Math.max(this.shaking, much)); }

  next(seconds: number, shakes: boolean): void {
    const { camera, at, up, aim, shot } = this;
    this.time += seconds;
    this.close = MathUtils.clamp(this.close + (this.going ? seconds / RIDE.down : -seconds / RIDE.up), 0, 1);
    if (this.close > 0) this.since += seconds;
    const k = smooth(this.close), lift = Math.PI / 2 + (CLOSE.high - Math.PI / 2) * smooth(Math.min(1, this.close * 1.05));
    // Seen from above north is up. On the way down it turns to its side, then goes on slowly.
    const round = (shot.round + (this.since - RIDE.down) * CLOSE.turn) * k, angle = ANGLE + (CLOSE_ANGLE - ANGLE) * k;
    const far = Math.exp(MathUtils.lerp(Math.log(this.high * half(ANGLE)), Math.log(CLOSE.far * half(CLOSE_ANGLE)), k)) / half(angle);
    aim.set(shot.x * k, CLOSE.aim * k, shot.z * k);
    at.set(Math.sin(round) * Math.cos(lift), Math.sin(lift), Math.cos(round) * Math.cos(lift)).multiplyScalar(far).add(aim);
    up.set(-Math.sin(round) * Math.sin(lift), Math.cos(lift), -Math.cos(round) * Math.sin(lift));
    camera.fov = angle;
    camera.near = Math.max(0.2, far * 0.1);
    camera.far = far + 90;
    camera.position.copy(at);
    camera.quaternion.setFromRotationMatrix(this.look.lookAt(at, aim, up));
    this.shaking = Math.max(0, this.shaking - seconds * 4.5);
    if (shakes && this.shaking > 0) {
      const much = this.shaking ** 2 * 0.12 * (1 - k * 0.7), t = this.time * 55;
      camera.position.x += Math.sin(t * 1.1) * much;
      camera.position.z += Math.cos(t * 1.37 + 1) * much;
      camera.rotateZ(Math.sin(t * 0.9) * much * 0.02);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

/** From which side the two can be seen best: nothing in between, and from the middle of the arena, away from the stands */
export function sideFor(arena: Arena, x: number, z: number): number {
  let best = 0, most = -Infinity;
  for (let i = 0; i < 24; i++) {
    const round = (i / 24 - 0.5) * Math.PI * 2;
    let worth = -Math.abs(round) * 0.25;
    for (const later of [0, 0.4, 0.8]) for (let far = 0.8; far <= CLOSE.far; far += 0.4) {
      const r = round + later, px = x + Math.sin(r) * far + arena.width / 2, py = z + Math.cos(r) * far + arena.height / 2;
      const inWall = arena.walls.some((w) => px > w.x - 0.4 && px < w.x + w.width + 0.4 && py > w.y - 0.4 && py < w.y + w.height + 0.4);
      const inColumn = arena.columns.some((c) => Math.hypot(px - c.x, py - c.y) < c.radius + 0.4);
      const outside = px < 0.3 || py < 0.3 || px > arena.width - 0.3 || py > arena.height - 0.3;
      if (inWall || inColumn || outside) worth -= 1;
    }
    if (worth > most) { most = worth; best = round; }
  }
  return best;
}
