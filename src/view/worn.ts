/**
 * What a round leaves on somebody: sand from the ground, blood from blows and from whoever falls next to them. Only from what happens
 * (`events`), never from chance, so it is the same on every device. With the next round it is gone. It is seen close by, see near.ts.
 */
import { wrapDeltaIn, type GameEvent, type World } from '../sim';
import type { Kind } from './near';

/** How much of all there can be, each time */
const HIT = 0.3, FIST = 0.12, DIES = 0.85, KILLS = 0.4, BESIDE = 0.22, ROLLS = 0.16, FALLS = 0.3, WRESTLES = 0.05;
/** Metres: so close to somebody who dies one gets something of it. Seconds until it is seen. */
const SPLASH = 1.9, COMES = 0.22;

interface Marks { blood: number; sand: number; seen: Record<Kind, number> }

export class WornOn {
  private all: Marks[] = [];
  begin(count: number): void { this.all = Array.from({ length: count }, () => ({ blood: 0, sand: 0, seen: { blood: 0, sand: 0 } })); }

  next({ arena, fighters }: World, events: readonly GameEvent[], seconds: number): void {
    for (const e of events) this.happens(e, arena, fighters);
    const part = 1 - Math.exp(-seconds / COMES);
    for (const m of this.all) for (const kind of ['blood', 'sand'] as const) m.seen[kind] += (m[kind] - m.seen[kind]) * part;
  }
  of(who: number, kind: Kind): number { return this.all[who]?.seen[kind] ?? 0; }

  private happens(e: GameEvent, arena: World['arena'], fighters: World['fighters']): void {
    switch (e.type) {
      case 'hit': this.more(e.who, 'blood', e.kind === 'fist' ? FIST : HIT); break;
      case 'death': {
        const at = fighters[e.who]!;
        this.more(e.who, 'blood', DIES);
        this.more(e.who, 'sand', FALLS);
        for (const f of fighters) {
          if (f.id === e.who) continue;
          const [dx, dy] = wrapDeltaIn(arena, f.x - at.x, f.y - at.y);
          if (dx * dx + dy * dy < SPLASH * SPLASH) this.more(f.id, 'blood', f.id === e.by ? KILLS : BESIDE);
        }
        break;
      }
      case 'roll': this.more(e.who, 'sand', ROLLS); break;
      case 'down': case 'lands': this.more(e.who, 'sand', FALLS); break;
      case 'punch': this.more(e.who, 'sand', WRESTLES); this.more(e.on, 'sand', WRESTLES); this.more(e.on, 'blood', WRESTLES); break;
    }
  }
  private more(who: number, kind: Kind, much: number): void { const m = this.all[who]; if (m) m[kind] = Math.min(1, m[kind] + much); }
}
