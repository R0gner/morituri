/** From the pointer on the screen to what an Input says: where the gladiator of the person with the mouse looks, as they are seen. */
import { midway, numbers, paceOf, type Frame, type Part } from './sim';

interface Point { x: number; y: number }
export interface Aimed { lookX: number; lookY: number; /** The dead do not look, they move their mark */ mark: Point | null }

/** Metres above the sand: seen from above, somebody is where their chest is, and there one points at them */
const CHEST = 1;
/** Closer than that to themselves a direction means nothing, and they go on looking where they looked */
const NEAR = 0.3;
/** Metres for one step of the mark, steps over which it settles into the pointer without overshooting HURRY or online delay, and edge margin */
const STEP = numbers.MARK * numbers.STEP, SETTLE = 4, EDGE = 0.1;

export class Aim implements Part {
  private frame: Frame | null = null;
  private last: Point = { x: 0, y: 0 };

  /** place: which place in the arena is seen at this pixel, so high above the sand */
  constructor(private readonly place: (x: number, y: number, height: number) => Point | null) {}

  begin(): void { this.frame = null; this.last = { x: 0, y: 0 }; }
  show(frame: Frame): void { this.frame = frame; }

  /** null: nobody is seen who could look there */
  at(person: string, pointer: Point): Aimed | null {
    const { frame } = this, i = frame?.world.fighters.findIndex((f) => f.person === person) ?? -1;
    if (!frame || i < 0) return null;
    const { world: { arena, fighters }, before, blend } = frame, f = fighters[i]!;
    if (f.state === 'dead') return { lookX: 0, lookY: 0, mark: f.mark ? this.toMark(f.mark, pointer, arena) : null };
    const to = this.place(pointer.x, pointer.y, CHEST), at = midway(arena, before.fighters[i], f, blend), { last } = this;
    // Straight there, also with an open edge: whoever wants to go through it points to it
    const x = to ? to.x - at.x : 0, y = to ? to.y - at.y : 0, far = Math.hypot(x, y);
    if (far > NEAR) this.last = { x: x / far, y: y / far };
    return { lookX: (far > NEAR ? this.last : last).x, lookY: (far > NEAR ? this.last : last).y, mark: null };
  }
  private toMark(mark: Point, pointer: Point, { width, height }: { width: number; height: number }): Point {
    const to = this.place(pointer.x, pointer.y, 0);
    if (!to) return { x: 0, y: 0 };
    const pace = paceOf(this.frame?.slow ?? 1), settle = STEP * pace * SETTLE;
    const inside = (v: number, size: number): number => Math.max(EDGE, Math.min(size - EDGE, v)), x = inside(to.x, width) - mark.x, y = inside(to.y, height) - mark.y, much = Math.max(settle, Math.hypot(x, y));
    return { x: x / much, y: y / much };
  }
}
