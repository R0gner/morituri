/** What hangs from something that moves: stays behind, swings on when that stops. Metres of the hem for the skirt, of the tip for the crest. */
import { MathUtils, Vector3 } from 'three/webgpu';

const { clamp } = MathUtils, way = new Vector3();
export class Swing {
  x = 0;
  z = 0;
  private vx = 0;
  private vz = 0;
  private readonly was = new Vector3();

  /** follows: how far it stays behind at 1 m/s. stiff, slows: of the spring. */
  constructor(private readonly follows: number, private readonly most: number, private readonly stiff: number, private readonly slows: number) {}

  next(place: Vector3, seconds: number): void {
    const dt = Math.min(seconds, 0.034), { follows, most, stiff, slows } = this;
    if (dt <= 0) return;
    way.copy(place).sub(this.was).divideScalar(dt);
    this.was.copy(place);
    // Through an edge, or somewhere for the first time
    if (way.lengthSq() > 400) way.set(0, 0, 0);
    this.vx += ((clamp(-way.x * follows, -most, most) - this.x) * stiff - this.vx * slows) * dt;
    this.vz += ((clamp(-way.z * follows, -most, most) - this.z) * stiff - this.vz * slows) * dt;
    this.x = clamp(this.x + this.vx * dt, -most * 1.5, most * 1.5);
    this.z = clamp(this.z + this.vz * dt, -most * 1.5, most * 1.5);
  }
}
