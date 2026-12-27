/** What was remarkable in a match, read from the events. And the places in every round, for the points of the lobby. */
import { t } from '../i18n';
import type { Frame, Part, Person, World } from '../sim';
import { fill } from './dom';

export class Deeds implements Part {
  private readonly kills = new Map<string, number>();
  private readonly thrown = new Map<string, number>();
  private readonly own = new Map<string, number>();
  private readonly points = new Map<string, number>();
  private readonly flown = new Map<number, number>();
  private names = new Map<string, string>();
  private longest = { person: '', metres: 0 };
  /** Who died in this round, the first one first */
  private dead: string[] = [];

  clear(): void {
    for (const m of this.maps) m.clear();
    this.longest = { person: '', metres: 0 };
  }
  /** For another page that goes on with this match */
  keep(): unknown { return [...this.maps.map((m) => [...m]), this.longest]; }
  back(kept: unknown): void {
    const all = kept as unknown[];
    this.maps.forEach((m, i) => { for (const [k, v] of all[i] as [string, never][]) m.set(k, v); });
    this.longest = all[this.maps.length] as Deeds['longest'];
  }
  private get maps(): Map<string, unknown>[] { return [this.kills, this.thrown, this.own, this.points, this.names]; }
  begin(_: World, people: readonly Person[]): void {
    this.dead = [];
    this.flown.clear();
    for (const p of people) this.names.set(p.id, p.name);
  }
  show({ world, events, seconds, slow }: Frame): void {
    for (const thing of world.things) if (thing.mode === 'air') this.flown.set(thing.id, (this.flown.get(thing.id) ?? 0) + Math.hypot(thing.vx, thing.vy) * seconds * slow);
    const nameOf = (id: number): string => world.fighters[id]?.person ?? '';
    for (const e of events) {
      switch (e.type) {
        case 'throw': this.flown.set(e.thing, 0); break;
        case 'hit': {
          if (!e.thrown) break;
          const thing = world.things.filter((x) => x.kind === e.kind).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0], metres = thing ? this.flown.get(thing.id) ?? 0 : 0;
          if (metres > this.longest.metres && e.by >= 0) this.longest = { person: nameOf(e.by), metres };
          if (e.kills) count(e.by === e.who ? this.own : this.thrown, nameOf(e.by));
          break;
        }
        case 'death':
          this.dead.push(nameOf(e.who));
          if (e.by >= 0 && e.by !== e.who) count(this.kills, nameOf(e.by));
          break;
        default:
      }
    }
  }
  /** A round is over: the last one gets 100, the first who died 0, the others in between, so that somebody average gets half */
  counted(world: World): void {
    const last = world.fighters.map((f) => f.person).filter((p) => !this.dead.includes(p)), order = [...this.dead, ...last];
    order.forEach((p, i) => this.points.set(p, (this.points.get(p) ?? 0) + (order.length > 1 ? (100 * i) / (order.length - 1) : 0)));
  }
  /** Nobody has more than the winner */
  pointsOf(people: readonly string[], winner: string | null): Record<string, number> {
    const all = Object.fromEntries(people.map((p) => [p, Math.round(this.points.get(p) ?? 0)]));
    if (winner && winner in all) all[winner] = Math.max(...Object.values(all));
    return all;
  }
  /** At most three lines for the end */
  lines(): { label: string; value: string }[] {
    const words = t().ui.end, out: { label: string; value: string }[] = [];
    const best = (label: string, from: Map<string, number>, least: number): void => {
      const [person, many] = [...from].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
      if (person && many >= least) out.push({ label, value: `${this.names.get(person) ?? ''} ${many}` });
    };
    best(words.own, this.own, 1);
    best(words.kills, this.kills, 1);
    if (this.longest.metres >= 4) out.push({ label: words.longest, value: `${this.names.get(this.longest.person) ?? ''} ${fill(words.metres, { n: Math.round(this.longest.metres) })}` });
    best(words.thrown, this.thrown, 1);
    return out.slice(0, 3);
  }
}
const count = (map: Map<string, number>, person: string): void => { map.set(person, (map.get(person) ?? 0) + 1); };
