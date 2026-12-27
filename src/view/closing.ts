/**
 * The edge closes: outside of the open middle the crowd throws spears. All have to understand it at once, so out there the sand lies in
 * the dark, dark red and deeper the farther out, along the line burns a light, and inside of it the sand is lit. Nothing here knows
 * more than world.edge.
 */
import { Color, Vector3 } from 'three/webgpu';
import { numbers, openGround, type Frame, type Rect, type World } from '../sim';
import { BEYOND } from './ground';
import { copiesOf } from './pen';
import type { Quads } from './quads';

const NIGHT = new Color(0.085, 0.008, 0.006), FIRE = new Color(1.5, 0.3, 0.035), CORE = new Color(2.3, 1.05, 0.25), LIGHT = new Color(1.2, 0.7, 0.3), DEATH = new Color(2.4, 0.42, 0.1), SHADE = new Color(0.012, 0.004, 0.003), SMOKE = new Color(0.2, 0.1, 0.06);
/** Metres: from the line to where it is darkest, and how far its light falls inside */
const DEEP = 2.2, SPILL = 1.1;
/** Seconds until all of it is there, and in which it fades after the last kill */
const COMES = 1.2, GOES = 0.5;
/** Metres between two flames */
const EACH = 0.62;

/** How strongly it is seen, 0 to 1. `time`: since it began. */
export const strengthAt = (time: number): number => { const t = Math.min(1, Math.max(0, time / COMES)); return t * t * (3 - 2 * t); };

export class Closing {
  private real = 0;
  private shown = 0;

  begin(): void { this.shown = 0; }

  /** still: 1 seen from above, 0 close by. True while it closes. */
  show({ world, seconds }: Frame, ground: Quads, air: Quads, still: number): boolean {
    this.real += seconds;
    const over = world.phase === 'over', since = (world.edge / numbers.CLOSING.most) * numbers.CLOSING.time;
    this.shown = over ? Math.max(0, this.shown - seconds / GOES) : world.edge ? strengthAt(since) : 0;
    if (!this.shown) return false;
    const { width, height } = world.arena, open = openGround(world), strong = this.shown * still;
    const line: Rect = { ...open, x: open.x - width / 2, y: open.y - height / 2 };
    this.frame(ground, line, 0, DEEP, NIGHT, 0.5 * strong, 0.84 * strong);
    this.frame(ground, line, DEEP, width / 2 + BEYOND, NIGHT, 0.84 * strong, 0.88 * strong);
    this.frame(ground, line, 0, -SPILL, LIGHT, 0.2 * strong, 0);
    this.fire(ground, air, line, strong);
    if (!over) this.spears(world, ground, strong);
    return !over;
  }

  /** Four pieces around the line, from so many metres outside of it to so many. Less than 0: inside. */
  private frame(ground: Quads, { x, y, width, height }: Rect, from: number, to: number, color: Color, first: number, second: number): void {
    const corner = (n: number, far: number, out: Vector3): Vector3 => out.set(n === 0 || n === 3 ? x - far : x + width + far, 0.017, n < 2 ? y - far : y + height + far);
    for (let n = 0; n < 4; n++) ground.strip(corner(n, from, A0), corner((n + 1) % 4, from, B0), corner(n, to, A1), corner((n + 1) % 4, to, B1), color, first, second);
  }

  /** Where the next ones come down: a dark spot and a ring that closes, larger than for a stone, because this one kills */
  private spears({ arena, stones }: World, ground: Quads, strong: number): void {
    for (const s of stones) if (s.kind === 'spear') for (const [dx, dz] of copiesOf(arena, s.x, s.y, 2)) {
      const x = s.x - arena.width / 2 + dx, z = s.y - arena.height / 2 + dz, part = Math.min(1, s.landsIn / numbers.STONE.shadow), wide = 1.1 + part * 1.9;
      ground.flat('disc', x, 0.032, z, 1.9, 1.9, 0, SHADE, (0.9 - part * 0.3) * strong);
      for (const k of [1, 0.95, 0.9]) ground.flat('thin', x, 0.034, z, wide * k, wide * k, 0, DEATH, 0.95 * strong);
    }
  }

  /** Low flames along the line that lean outwards, and smoke above them */
  private fire(ground: Quads, air: Quads, { x, y, width, height }: Rect, strong: number): void {
    const sides = [[x, y, 1, 0, width], [x + width, y, 0, 1, height], [x + width, y + height, -1, 0, width], [x, y + height, 0, -1, height]] as const;
    sides.forEach(([sx, sz, dx, dz, long], side) => {
      const n = Math.ceil(long / EACH), each = long / n, angle = Math.atan2(dz, dx);
      for (let i = 0; i < n; i++) {
        const along = (i + 0.5) * each, px = sx + dx * along, pz = sz + dz * along, beat = i * 2.4 + side * 1.7;
        const flares = 0.72 + 0.28 * Math.sin(this.real * 7 + beat) * Math.sin(this.real * 4.3 + beat * 1.9), way = (this.real * 1.1 + beat * 0.37) % 1;
        // To the left of the way around is outside
        const ox = dz * way * 0.5, oz = -dx * way * 0.5;
        ground.flat('glow', px, 0.028, pz, each * 2, 0.9, angle, FIRE, 0.7 * flares * strong);
        ground.flat('glow', px, 0.03, pz, each * 1.5, 0.12 + 0.1 * flares, angle, CORE, (0.2 + 0.6 * flares) * strong);
        // Two tongues each, never at the same place
        for (const [k, up] of [way, (way + 0.5) % 1].entries()) {
          const aside = Math.sin(beat * 5.3 + k * 2.1 + Math.floor(this.real * 1.1 + beat * 0.37 + k * 0.5)) * each * 0.6, big = (0.75 + 0.35 * Math.sin(beat * 3 + k)) * (1 - up * 0.65);
          air.facing('puff', px + dx * aside + dz * up * 0.55, 0.1 + up * 0.5, pz + dz * aside - dx * up * 0.55, big, big, beat + up * 2, up < 0.35 ? CORE : FIRE, 0.75 * Math.sin(up * Math.PI) * strong);
        }
        if (i % 3 === 0) air.facing('puff', px + ox * 3, 0.4 + way * 0.8, pz + oz * 3, 0.7 + way * 1.1, 0.7 + way * 1.1, beat - way, SMOKE, 0.3 * Math.sin(way * Math.PI) * strong);
      }
    });
  }
}
const A0 = new Vector3(), B0 = new Vector3(), A1 = new Vector3(), B1 = new Vector3();
