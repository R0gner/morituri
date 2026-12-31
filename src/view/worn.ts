/**
 * What a round leaves on somebody: sand from the ground, blood of others from each kill, and the own where the blow came from. Only from
 * what happens (`events`), never from chance, so it is the same on every device. With the next round it is gone. It is seen close by, see near.ts.
 * How much there is of blood says which splashes are there: each has a limit of its own in the picture (KILLS, WOUND in art/fighter/_nearPaint.py).
 */
import { wrapDeltaIn, type GameEvent, type World } from '../sim';
import { KINDS, type Kind } from './near';

/** How much of all there can be, each time. Three kills are all there is of the blood of others. */
const KILLS = 0.34, BESIDE = 0.12, ROLLS = 0.16, FALLS = 0.3, WRESTLES = 0.05;
/** The own does not add up, the worst counts */
const OWN = { fist: 0.18, blow: 0.45, last: 1 };
/** Metres: so close to somebody who dies one gets something of it, and so far away with a weapon in the hand. Seconds until it is seen. */
const SPLASH = 1.9, REACH = 3.2, COMES = 0.22;

type Amounts = Record<Kind, number>;
const none = (): Amounts => ({ sand: 0, blood: 0, wound: 0, behind: 0 });

export class WornOn {
  private all: { much: Amounts; seen: Amounts }[] = [];
  begin(count: number): void { this.all = Array.from({ length: count }, () => ({ much: none(), seen: none() })); }

  next({ arena, fighters }: World, events: readonly GameEvent[], seconds: number): void {
    for (const e of events) this.happens(e, arena, fighters);
    const part = 1 - Math.exp(-seconds / COMES);
    for (const { much, seen } of this.all) for (const kind of KINDS) seen[kind] += (much[kind] - seen[kind]) * part;
  }
  of(who: number, kind: Kind): number { return this.all[who]?.seen[kind] ?? 0; }

  private happens(e: GameEvent, arena: World['arena'], fighters: World['fighters']): void {
    switch (e.type) {
      case 'hit': this.bleeds(fighters[e.who]!, e.angle, e.kind === 'fist' ? OWN.fist : OWN.blow); break;
      case 'death': {
        const at = fighters[e.who]!;
        this.bleeds(at, e.angle, OWN.last);
        this.more(e.who, 'sand', FALLS);
        for (const f of fighters) {
          if (f.id === e.who) continue;
          const [dx, dy] = wrapDeltaIn(arena, f.x - at.x, f.y - at.y);
          const did = f.id === e.by;
          if (Math.hypot(dx, dy) < (did ? REACH : SPLASH)) this.more(f.id, 'blood', did ? KILLS : BESIDE);
        }
        break;
      }
      case 'roll': this.more(e.who, 'sand', ROLLS); break;
      case 'down': case 'lands': this.more(e.who, 'sand', FALLS); break;
      case 'punch': this.more(e.who, 'sand', WRESTLES); this.more(e.on, 'sand', WRESTLES); this.bleeds(fighters[e.on], null, OWN.fist); break;
    }
  }
  /** angle: which way the blow went. Whoever looks the same way got it from behind. null: into the face. */
  private bleeds(f: World['fighters'][number] | undefined, angle: number | null, much: number): void {
    const own = f && this.all[f.id]?.much;
    if (!own) return;
    const kind = angle !== null && Math.cos(f.angle - angle) > 0 ? 'behind' : 'wound';
    own[kind] = Math.max(own[kind], much);
  }
  private more(who: number, kind: Kind, much: number): void { const own = this.all[who]?.much; if (own) own[kind] = Math.min(1, own[kind] + much); }
}
