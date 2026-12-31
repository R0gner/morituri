/**
 * Hangs straight above the middle. After the last kill it rides down to the two, circles them, and rides back up: one movement,
 * always from one and the same formula, so there is no cut anywhere.
 */
import { MathUtils, Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Arena } from '../sim';
import { isOpen } from './arenas/edges';

/** Narrow and high up, so that nobody leans at the edges */
const ANGLE = 16, CLOSE_ANGLE = 32;
/**
 * Beyond a wall so much is seen, a little of the stands, and more of them if that fills the window. An open edge is the edge of the picture:
 * whoever is on it is cut there, and the other part is seen on the other side. Seen from above somebody is head and shoulders, so high is the cut.
 */
export const MARGIN = { least: 0.75, most: 2.4 }, CUT = 1.4;
export const RIDE = { down: 0.5, up: 0.55 };
const CLOSE = { far: 5.5, narrow: 4.4, high: 0.2, aim: 1.05, turn: 0.42 };

/** So long it goes over from the one who was hit to the winner, and how much the winner is beside the middle at the end of a match */
const GLIDE = 0.9, ASIDE = 0.2;
/** Seconds: so far it goes on around them, then back, as far as that to the other side */
const SWAY = 2.4;

/** So many seconds after it has arrived most of the hit is seen */
const SEEN = 0.4;

const half = (degrees: number): number => Math.tan((degrees * Math.PI) / 360);
const smooth = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** The shape of the picture that comes closest to a window, and how high the camera hangs for it */
export function shapeFor(arena: Arena, window: number): { aspect: number; high: number } {
  const w = arena.width / 2, h = arena.height / 2, steep = half(ANGLE), beside = isOpen(arena, 'y'), above = isOpen(arena, 'x');
  /** Half of what is seen on the sand from left to right, if it is so much from the middle to the top */
  const wide = (tall: number): number => (beside ? (w * tall) / (tall - CUT * steep) : w + MARGIN.least);
  const least = above ? h + CUT * steep : h + MARGIN.least, most = above ? least : h + MARGIN.most;
  const wanted = beside ? w / window + CUT * steep : wide(least) / window, tall = Math.min(most, Math.max(least, wanted));
  const widest = beside ? wide(tall) : w + MARGIN.most, across = Math.min(widest, Math.max(wide(tall), tall * window));
  return { aspect: across / tall, high: tall / steep };
}
export interface Picture { left: number; top: number; width: number; height: number }

/** Where the picture is in a window, in whole pixels. What is left over is the frame. */
export function pictureIn(arena: Arena, width: number, height: number): Picture {
  const { aspect } = shapeFor(arena, width / height);
  const wide = Math.max(1, Math.floor(width)), tall = Math.max(1, Math.floor(height));
  const w = Math.max(1, Math.min(wide, Math.floor(tall * aspect + 1e-9))), h = Math.max(1, Math.min(tall, Math.floor(wide / aspect + 1e-9)));
  return { left: Math.floor((wide - w) / 2), top: Math.floor((tall - h) / 2), width: w, height: h };
}

/** Whether something at this place, x and z from the middle of the arena and `y` high, is in the picture from above, or less than `more` metres beside it */
export function inPicture(high: number, aspect: number, x: number, y: number, z: number, more: number): boolean {
  const reach = (high - y) * half(ANGLE);
  return Math.abs(x) < reach * aspect + more && Math.abs(z) < reach + more;
}

/** round: from which side. turn: how fast it circles, and which way. far: from how far away. */
export interface Shot { x: number; z: number; round: number; turn: number; far: number }

export class Eye {
  readonly camera = new PerspectiveCamera(ANGLE, 1, 1, 200);
  /** 0: above, 1: down there */
  close = 0;
  private shot: Shot = { x: 0, z: 0, round: 0, turn: CLOSE.turn, far: CLOSE.far };
  private from: Shot | null = null;                 // where it looked before it glided on, and for how long already
  private gone = 0;
  /** 1: what it looks at is on the right, beside a menu */
  aside = 0;
  private going = false;
  private since = 0;
  private shaking = 0;
  private time = 0;
  private high = 40;
  private readonly at = new Vector3();
  private readonly up = new Vector3();
  private readonly aim = new Vector3();
  private readonly look = new Matrix4();

  /** For a window of this size. Returns where the picture sits in it, from the same measurement. */
  fit(arena: Arena, width: number, height: number): Picture {
    const { high } = shapeFor(arena, width / height), box = pictureIn(arena, width, height);
    this.camera.aspect = box.width / box.height;
    this.high = high;
    return box;
  }
  /** How high it hangs while it is above */
  get height(): number { return this.high; }
  ride(shot: Shot): void { this.shot = shot; this.from = null; this.aside = 0; this.going = true; this.since = 0; }
  /** Down there already: on to something else, in one movement */
  glide(shot: Shot): void {
    const now = this.now();
    this.from = { ...now, turn: this.shot.turn };
    this.gone = 0;
    this.shot = { ...shot, round: now.round + Math.atan2(Math.sin(shot.round - now.round), Math.cos(shot.round - now.round)) };
  }
  /** What it has glided on to moves */
  follow(x: number, z: number): void { this.shot.x = x; this.shot.z = z; }
  /** What it looks at */
  get middle(): { x: number; z: number } { return this.now(); }
  /** Where it is around that */
  get round(): number { return this.now().round; }
  /** An angle of the rules: whoever looks there looks at the camera */
  get faces(): number { return Math.PI / 2 - this.round; }
  private now(): Shot {
    const { shot, from, gone } = this;
    if (!from) return { ...shot, round: shot.round + (this.since - RIDE.down) * shot.turn };
    // To and fro: it may stay for as long as people look at the last menu
    const round = shot.round + SWAY * Math.sin(gone / SWAY) * shot.turn;
    if (gone >= GLIDE) return { ...shot, round };
    const k = smooth(gone / GLIDE), mix = (a: number, b: number): number => a + (b - a) * k;
    return { x: mix(from.x, shot.x), z: mix(from.z, shot.z), far: mix(from.far, shot.far), round: mix(from.round + gone * from.turn, round), turn: shot.turn };
  }
  back(): void { this.going = false; }
  shake(much: number): void { this.shaking = Math.min(1, Math.max(this.shaking, much)); }

  next(seconds: number, shakes: boolean): void {
    const { camera, at, up, aim } = this;
    this.time += seconds;
    this.close = MathUtils.clamp(this.close + (this.going ? seconds / RIDE.down : -seconds / RIDE.up), 0, 1);
    if (this.close > 0) { this.since += seconds; this.gone += seconds; }
    const shot = this.now();
    const k = smooth(this.close), lift = Math.PI / 2 + (CLOSE.high - Math.PI / 2) * smooth(Math.min(1, this.close * 1.05));
    // Seen from above north is up. On the way down it turns to its side, then goes on slowly.
    const round = shot.round * k, angle = ANGLE + (CLOSE_ANGLE - ANGLE) * k;
    const far = Math.exp(MathUtils.lerp(Math.log(this.high * half(ANGLE)), Math.log(shot.far * half(CLOSE_ANGLE)), k)) / half(angle);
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
    if (this.aside * k > 0) camera.setViewOffset(1, 1, -ASIDE * this.aside * k, 0, 1, 1); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}

const ray = new Vector3();
/** The other way round: which place of the arena is seen there, so high above the sand. x, y: -1 to 1, up is 1. null: only sky. */
export function below(camera: PerspectiveCamera, arena: Arena, x: number, y: number, height: number): { x: number; y: number } | null {
  const { x: fromX, y: high, z: fromZ } = camera.position, { x: dx, y: dy, z: dz } = ray.set(x, y, 0.5).unproject(camera).sub(camera.position), far = (height - high) / dy;
  return far > 0 && Number.isFinite(far) ? { x: fromX + dx * far + arena.width / 2, y: fromZ + dz * far + arena.height / 2 } : null;
}

/** Whether there is something at this place that hides what is behind it. Behind an open edge there is nothing but sand for a while. */
export function stands(arena: Arena, x: number, y: number, outX: number, outY: number): boolean {
  return x < -outX || y < -outY || x > arena.width + outX || y > arena.height + outY
    || arena.walls.some((w) => x > w.x - 0.3 && x < w.x + w.width + 0.3 && y > w.y - 0.3 && y < w.y + w.height + 0.3)
    || arena.columns.some((c) => Math.hypot(x - c.x, y - c.y) < c.radius + 0.25);
}
/**
 * How the two are seen best: nothing in between for as long as it circles them, and across the line on which the hit came, so that neither
 * hides the other or the blade. line: that direction, as angles in the rules. Where it is narrow it stands closer, or circles the other way.
 */
export function shotAt(arena: Arena, x: number, z: number, line = 0): Shot {
  let best: Shot = { x, z, round: 0, turn: CLOSE.turn, far: CLOSE.far }, most = -Infinity;
  const outX = isOpen(arena, 'y') ? 3 : -0.3, outY = isOpen(arena, 'x') ? 3 : -0.3;
  for (const far of [CLOSE.far, CLOSE.narrow]) for (const turn of [CLOSE.turn, -CLOSE.turn]) for (let i = 0; i < 24; i++) {
    const round = (i / 24 - 0.5) * Math.PI * 2;
    let worth = -Math.abs(round) * 0.25 + Math.abs(Math.cos(round + turn * SEEN + line)) * 5 - (far < CLOSE.far ? 1 : 0);
    // Seconds after it has arrived, and the two and the place where one falls
    for (let later = -0.1; later < 1.7; later += 0.2) for (const beside of [-1.1, 0, 1.1]) {
      const r = round + later * turn, tx = x + Math.cos(line) * beside, tz = z + Math.sin(line) * beside, cx = x + Math.sin(r) * far, cz = z + Math.cos(r) * far;
      for (let way = 0.15; way <= 1; way += 0.085) if (stands(arena, tx + (cx - tx) * way + arena.width / 2, tz + (cz - tz) * way + arena.height / 2, outX, outY)) worth -= 0.5;
    }
    if (worth > most) { most = worth; best = { x, z, round, turn, far }; }
  }
  return best;
}
/** For the winner: from where it is now with as little turning as possible. line: across it, as angles in the rules. null: they turn to the camera. */
export function shotFor(arena: Arena, x: number, z: number, now: number, line: number | null): Shot {
  let best: Shot = { x, z, round: now, turn: CLOSE.turn, far: CLOSE.narrow }, most = -Infinity;
  const outX = isOpen(arena, 'y') ? 3 : -0.3, outY = isOpen(arena, 'x') ? 3 : -0.3;
  for (const far of [CLOSE.narrow, CLOSE.far, 3.4]) for (const turn of [CLOSE.turn / 2, -CLOSE.turn / 2]) for (let i = -9; i <= 9; i++) {
    const round = now + (i / 18) * Math.PI;
    let worth = -Math.abs(i) * 0.12 - Math.abs(far - CLOSE.narrow) + (line === null ? 0 : Math.abs(Math.cos(round + line)) * 2.5);
    for (let later = -SWAY; later <= SWAY; later += SWAY / 4) {
      const r = round + later * turn, cx = Math.sin(r) * far, cz = Math.cos(r) * far;
      for (let way = 0.15; way <= 1; way += 0.085) if (stands(arena, x + cx * way + arena.width / 2, z + cz * way + arena.height / 2, outX, outY)) worth -= 0.5;
    }
    if (worth > most) { most = worth; best = { x, z, round, turn, far }; }
  }
  return best;
}
