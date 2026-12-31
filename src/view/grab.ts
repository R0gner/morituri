/**
 * What the button to pick up would take now: a thin ring around it in the colour of whoever would get it, and below it a dot for each hand it
 * needs. Is the hand full that it needs, the ring is broken: then the button has to be held, and what is in that hand falls.
 * The rules say what it is (`wouldTake`), so nobody sees something else than they get. Only for people who sit here.
 */
import type { Color } from 'three/webgpu';
import { WEAPONS, wouldTake, type Fighter, type Thing, type World } from '../sim';
import { rimOf } from './colors';
import { arc, DARK, onWall } from './marks';
import { copiesOf } from './pen';
import type { Quads } from './quads';
import { settings } from './settings';

/** Metres. gap: from ring to ring if two would take the same. */
const RING = 0.62, WIDE = 0.055, RIM = 0.035, GAP = 0.13, DOT = 0.085, PIECES = 22, PARTS = 6;
/** In these they can take something at once, or in a moment */
const READY: ReadonlySet<Fighter['state']> = new Set(['free', 'roll', 'strike', 'throw']);

/** Who would take what: with a tap, and by holding the button */
export function grabs(world: World, people: readonly { id: string; bot: boolean }[]): { who: Fighter; thing: Thing; swap: boolean }[] {
  if (world.phase !== 'fight') return [];
  return world.fighters.flatMap((who) => {
    const person = people.find((p) => p.id === who.person);
    if (!person || person.bot || !settings.own(who.person) || !READY.has(who.state)) return [];
    const { tap, swap } = wouldTake(world, who);
    return [...(tap ? [{ who, thing: tap, swap: false }] : []), ...(swap ? [{ who, thing: swap, swap: true }] : [])];
  });
}

export function showGrabs(world: World, people: readonly { id: string; bot: boolean }[], colors: readonly Color[], { ground, above }: { ground: Quads; above: Quads }): void {
  const { arena } = world, around = new Map<number, number>();
  for (const { who, thing, swap } of grabs(world, people)) {
    const nth = around.get(thing.id) ?? 0, ring = RING + nth * GAP, color = colors[who.id]!, light = rimOf(color) ?? DARK, on = onWall(arena, thing) ? above : ground;
    around.set(thing.id, nth + 1);
    for (const [dx, dz] of copiesOf(arena, thing.x, thing.y, 1)) {
      const x = thing.x - arena.width / 2 + dx, z = thing.y - arena.height / 2 + dz;
      for (let i = 0, n = swap ? PARTS : 1, each = (Math.PI * 2) / n; i < n; i++) {
        const from = i * each, to = from + each * (swap ? 0.5 : 1), pieces = swap ? 4 : PIECES;
        arc(on, x, z, ring - RIM, ring + WIDE + RIM, from, to, light, 0.7, pieces);
        arc(on, x, z, ring, ring + WIDE, from, to, color, 1, pieces);
      }
      if (nth) continue;                            // how many hands it needs is the same for the next one
      const { hands } = WEAPONS[thing.kind];
      for (let i = 0; i < hands; i++) {
        const at = x + (i - (hands - 1) / 2) * DOT * 3.4, below = z + RING + 0.32;
        arc(on, at, below, 0, DOT + RIM, 0, Math.PI * 2, light, 0.85, 10);
        arc(on, at, below, 0, DOT, 0, Math.PI * 2, color, 1, 10);
      }
    }
  }
}
