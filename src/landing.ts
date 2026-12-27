/**
 * The rules find out whom a strike meets in the first moment of its active time, when the drawn weapon has only begun its way. So here
 * a hit is held back until the weapon is there, for the picture, the sound and the signs alike: this is the only place that does it.
 *
 *   events   of the hit come when the weapon is there, in their order. What has just been held back is in `soon`.
 *   world    whoever is hit is until then as they were, and so is whoever staggers because a shield or a weapon was in the way
 *   meets    who meets whom at the moment, and since when: the weapon is drawn by that clock
 *
 * Nothing of this changes the rules, and online nothing of it goes back: it only sees what is shown, and an event once.
 */
import { numbers, strikeOf, type Fighter, type Frame, type GameEvent, type Meeting, type World } from './sim';

/** Seconds of the rules until the weapon is there. The last kill is seen slowly: it comes when the camera is almost down there. */
const LANDS = { there: 2 * numbers.STEP, last: 0.06 };
const landsIn = (world: World): number => (world.phase === 'over' ? LANDS.last : LANDS.there);
/** Somebody else's device says who dies. For so long at most a weapon waits for it in whoever it has met. */
const WAITS = 0.25;
const ALMOST = 1e-6;

interface Late {
  left: number;
  since: number;
  events: GameEvent[];
  /** Who is shown as they were. on: whom they have met, if it was their strike that ends here */
  people: { was: Fighter; on: number }[];
  /** The next thing had this number: what has fallen out of their hands since is still seen in them */
  things: number;
}
interface Met extends Meeting { known: number; time: number; waited: number }

export class Landing {
  private late: Late[] = [];
  private met = new Map<number, Met>();
  private last: Fighter[] = [];
  private things = 0;

  clear(): void { this.late = []; this.met.clear(); this.last = []; }

  next(frame: Frame): Frame {
    const { world } = frame, time = frame.seconds * frame.slow, out: GameEvent[] = [], soon: GameEvent[] = [];
    if (this.last.length !== world.fighters.length) { this.clear(); this.keep(world); }
    for (const l of this.late) { l.left -= time; l.since += time; }
    for (const m of this.met.values()) this.goOn(m, world, time);
    for (const f of world.fighters) this.meet(world, f, time);
    for (const l of this.late) if (l.left <= ALMOST) out.push(...l.events);
    this.late = this.late.filter((l) => l.left > ALMOST);
    for (const e of frame.events) {
      const l = this.holds(e, world, time);
      (l?.events ?? out).push(e);
      if (l) soon.push(e);
    }
    const shown = this.late.length ? this.asTheyWere(frame) : frame;
    this.keep(world);
    return { ...shown, events: out, soon, meets: this.met };
  }
  private keep(world: World): void {
    const late = new Set(this.late.flatMap((l) => l.people.map((p) => p.was.id)));
    this.last = world.fighters.map((f, i) => (late.has(f.id) ? this.last[i]! : { ...f, struck: f.struck.slice(), holds: [...f.holds] }));
    this.things = world.nextThing;
  }

  /** Has the strike of f met somebody since the last picture? */
  private meet(world: World, f: Fighter, time: number): void {
    const m = this.met.get(f.id);
    if (f.state !== 'strike') {
      if (m && !this.ofPerson(f.id)) this.met.delete(f.id);
      return;
    }
    const known = m && f.time >= m.time - 0.1 ? m.known : 0;
    if (f.struck.length > known) { this.met.set(f.id, { who: f.struck[known]!, since: time > 0.1 ? time : 0, there: landsIn(world), known: f.struck.length, time: f.time, waited: 0 }); return; }
    if (m && known) m.time = f.time;
    if (m && !known) this.met.delete(f.id);
  }
  private goOn(m: Met, world: World, time: number): void {
    const by = world.fighters.find((f) => this.met.get(f.id) === m), who = world.fighters[m.who], rests = m.there + 0.04;
    // Online: whoever is struck by a blade and still stands has not been said to be dead yet
    const waits = by?.state === 'strike' && strikeOf(by.holds[by.hand]).effect === 'kill' && who && who.state !== 'dead' && m.waited < WAITS && m.since + time > rests;
    if (waits) m.waited += time;
    m.since = waits ? Math.max(m.since, rests) : m.since + time;
  }

  /** What this belongs to, if it has to wait */
  private holds(e: GameEvent, world: World, time: number): Late | null {
    switch (e.type) {
      case 'hit': case 'block': return this.ofPerson(e.who) ?? (this.last[e.by]?.state === 'strike' && !('thrown' in e && e.thrown) ? this.begin(world, time, e.by, [[e.who, -1], ...(world.fighters[e.by]!.state === 'strike' ? [] : [[e.by, e.who] as const])]) : null);
      case 'clash': return this.begin(world, time, e.a, [[e.a, e.b], [e.b, e.a]]);
      case 'punch': return this.last[e.who]?.state === 'pin' ? this.begin(world, time, -1, e.left > 0 ? [] : [[e.on, -1], [e.who, -1]]) : null;
      case 'death': case 'down': case 'drop': return this.ofPerson(e.who);
      case 'twoLeft': case 'roundOver': return this.late.find((l) => l.events.some((o) => o.type === 'death')) ?? null;
      default: return null;
    }
  }
  private ofPerson(who: number): Late | null { return this.late.find((l) => l.people.some((p) => p.was.id === who)) ?? null; }
  private begin(world: World, time: number, by: number, people: readonly (readonly [number, number])[]): Late | null {
    // Whoever met them longer ago, because a server had to say it first, is there already
    const met = this.met.get(by), there = met?.there ?? landsIn(world), left = there - (met?.since ?? 0);
    if (left <= ALMOST || time > 0.1) return null;
    for (const [who, on] of people) if (on >= 0 && !this.met.has(who)) this.met.set(who, { who: on, since: 0, there, known: 1, time: 0, waited: WAITS });
    const l: Late = { left, since: 0, events: [], things: this.things, people: people.filter(([who]) => !this.ofPerson(who) && world.fighters[who]).map(([who, on]) => ({ was: this.last[who]!, on })) };
    this.late.push(l);
    return l;
  }

  private asTheyWere(frame: Frame): Frame {
    const { world, before } = frame, fighters = world.fighters.slice(), places = before.fighters.slice(), hidden = new Set<number>();
    for (const { people, since, events, things } of this.late) {
      for (const { was, on } of people) {
        const f: Fighter = { ...was, time: was.time + since };
        if (on >= 0) f.struck = [...was.struck, on];
        // The last punch: begins now, and goes on when they have got up from whoever is dead
        if (was.state === 'pin') f.lasts = was.time + numbers.PIN.every;
        fighters[was.id] = f;
        places[was.id] = { ...places[was.id]!, x: was.x, y: was.y, angle: was.angle };
      }
      for (const e of events) if (e.type === 'drop') for (const t of world.things) if (t.id >= things && t.kind === e.kind && !hidden.has(t.id)) { hidden.add(t.id); break; }
    }
    return { ...frame, world: { ...world, fighters, things: hidden.size ? world.things.filter((t) => !hidden.has(t.id)) : world.things }, before: { ...before, fighters: places } };
  }
}
