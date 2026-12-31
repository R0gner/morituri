/**
 * The rules find out whom a strike meets in the first moment of its active time, when the drawn weapon has only begun its way. So here
 * a hit is held back until the weapon is there, for the picture, the sound and the signs alike: this is the only place that does it.
 *
 *   events   of the hit come when the weapon is there, in their order. What has just been held back is in `soon`.
 *   world    whoever is hit is until then as they were, and so is whoever staggers because a shield or a weapon was in the way
 *   meets    who meets whom at the moment, and since when: the weapon is drawn by that clock
 *
 * What is thrown is there when it hits. Only between the last two it is drawn a little behind when it comes close to somebody: if it is the
 * last kill, which is seen slowly and from close by, it still has a way to go and goes in when the camera is down there.
 *
 * Nothing of this changes the rules, and online nothing of it goes back: it only sees what is shown, and an event once.
 */
import { midway, numbers, paceOf, restOf, strikeOf, turnTo, wrapDeltaIn, type Arena, type Before, type Fighter, type Frame, type GameEvent, type Meeting, type Thing, type World } from './sim';

/** Seconds of the rules until the weapon is there. The last kill is seen slowly: it comes when the camera is almost down there. */
const LANDS = { there: 2 * numbers.STEP, last: 0.06 };
const landsIn = (world: World): number => (world.phase === 'over' ? LANDS.last : LANDS.there);
/** Somebody else's device says who dies. For so long at most a weapon waits for it in whoever it has met. */
const WAITS = 0.25;
/** What was drawn behind catches up with the rules in so many seconds */
const CATCHES_UP = 0.12;
/** So many metres behind, and from how far away on it falls behind */
const BEHIND = 0.4, CLOSE = 3;
const ALMOST = 1e-6;

interface Late {
  left: number;
  since: number;
  /** As long as the first picture of it was: whoever is struck in the middle of a blow goes on in it already, or they would stand still for one. Whose blow it is goes by its own clock. */
  first: number;
  events: GameEvent[];
  /** Who is shown as they were. on: whom they have met, if it was their strike that ends here */
  people: { was: Fighter; on: number }[];
  /** The next thing had this number: what has fallen out of their hands since is still seen in them */
  things: number;
}
interface Met extends Meeting { known: number; time: number; waited: number }

type Pose = { x: number; y: number; angle: number; height: number };
/** Something thrown that is drawn behind. into: whose hit it is. done: how much of its last way is behind it, after: seconds since it was there. */
interface Flight { from: Pose; to: Pose; done: number; waited: number; after: number; into: Late | null }
const poseOf = ({ x, y, angle, height }: Pose): Pose => ({ x, y, angle, height });
/** The short way, also around the edge */
function between(arena: Arena, a: Pose, b: Pose, t: number): Pose {
  const [dx, dy] = wrapDeltaIn(arena, b.x - a.x, b.y - a.y);
  return { x: a.x + dx * t, y: a.y + dy * t, angle: a.angle + turnTo(a.angle, b.angle) * t, height: a.height + (b.height - a.height) * t };
}

export class Landing {
  private late: Late[] = [];
  private met = new Map<number, Met>();
  private last: Fighter[] = [];
  private things = 0;
  /** What flew in the last picture, and where it was seen */
  private flying = new Map<number, Pose>();
  private flights = new Map<number, Flight>();

  clear(): void { this.late = []; this.flights.clear(); this.flying.clear(); this.met.clear(); this.last = []; }

  next(frame: Frame): Frame {
    const { world } = frame, time = frame.seconds * frame.slow, out: GameEvent[] = [], soon: GameEvent[] = [];
    if (this.last.length !== world.fighters.length) { this.clear(); this.keep(world, frame); }
    const seen = time / paceOf(frame.slow);
    for (const l of this.late) { l.left -= seen; l.since += time; }
    for (const m of this.met.values()) this.goOn(m, world, seen);
    for (const f of world.fighters) this.meet(world, f, seen);
    for (const l of this.late) if (l.left <= ALMOST) out.push(...l.events);
    this.late = this.late.filter((l) => l.left > ALMOST);
    this.fly(frame, time);
    for (const e of frame.events) {
      const l = this.holds(e, world, time);
      (l?.events ?? out).push(e);
      if (l) soon.push(e);
    }
    const shown = this.behind(this.late.length ? this.asTheyWere(frame) : frame);
    this.keep(world, frame);
    this.flying = new Map(world.things.filter(flies).map((t) => [t.id, between(world.arena, shown.before.things.get(t.id) ?? t, shown.world.things.find((o) => o.id === t.id) ?? t, frame.blend)]));
    return { ...shown, events: out, soon, meets: this.met };
  }
  /** As they were seen: whoever is held back goes on from there and does not jump to the step of the rules */
  private keep(world: World, frame: Frame): void {
    const { before, blend } = frame, rest = restOf(frame);
    const late = new Set(this.late.flatMap((l) => l.people.map((p) => p.was.id)));
    this.last = world.fighters.map((f, i) => (late.has(f.id) ? this.last[i]! : { ...midway(world.arena, before.fighters[i], f, blend), time: Math.max(0, f.time - rest), struck: f.struck.slice(), holds: [...f.holds] }));
    this.things = world.nextThing;
  }

  /** Something thrown is in somebody, and nothing says what it did to them: online they die once the server has said so. It waits for that. */
  private fly({ world, events }: Frame, time: number): void {
    for (const [id, m] of this.flights) {
      const t = world.things.find((o) => o.id === id);
      if (!t || t.mode !== 'air' || !t.falls || m.after > CATCHES_UP) { this.flights.delete(id); continue; }
      const { into } = m;
      if (into && this.late.includes(into)) { m.done += (1 - m.done) * Math.min(1, time / (into.left + time)); continue; }
      if (!into && (m.waited += time) < WAITS) { m.done += (0.5 - m.done) * Math.min(1, time * 6); continue; }
      if (into) m.done = 1;
      m.after += time;
    }
    if (time > 0.1) return;
    for (const t of world.things) {
      const from = this.flying.get(t.id);
      if (!from || t.mode !== 'air' || !t.falls || this.flights.has(t.id) || !world.fighters.some((f) => near(world, f, t))) continue;
      const says = events.some((e) => ('thing' in e && e.thing === t.id) || (e.type === 'block' && e.by === t.owner) || (e.type === 'hit' && e.thrown && !e.kills && e.by === t.owner));
      this.flights.set(t.id, { from, to: poseOf(t), done: 0, waited: says ? WAITS : 0, after: 0, into: null });
    }
  }
  /** The last kill was thrown: the one who dies waits for it. Any other does not. */
  private thrown(e: GameEvent & { type: 'hit' }, world: World, time: number): Late | null {
    const found = world.things.find((t) => { const m = this.flights.get(t.id); return !!m && !m.into && !m.after && t.kind === e.kind && t.owner === e.by; });
    if (!found) return null;
    const m = this.flights.get(found.id)!, l = e.kills && world.phase === 'over' ? this.begin(world, time, -1, [[e.who, -1]]) : null;
    if (l) m.into = l;
    // Nothing to see slowly: it goes on from where it was seen
    if (!l) m.waited = WAITS;
    return l;
  }
  private behind(frame: Frame): Frame {
    const { world, before } = frame, two = world.phase === 'fight' && world.fighters.filter((f) => f.state !== 'dead').length === 2;
    if (!this.flights.size && !(two && world.things.some(flies))) return frame;
    const places: Before['things'] = new Map(before.things);
    const things = world.things.map((t): Thing => {
      const m = this.flights.get(t.id);
      if (!m) {
        const late = two && flies(t) ? lag(world, t) : 0;
        if (!late) return t;
        const was = before.things.get(t.id);
        if (was) places.set(t.id, { ...was, x: was.x - t.vx * late, y: was.y - t.vy * late, angle: was.angle - t.spin * late });
        return { ...t, x: t.x - t.vx * late, y: t.y - t.vy * late, angle: t.angle - t.spin * late };
      }
      const at = between(world.arena, m.from, m.to, m.done), left = 1 - m.after / CATCHES_UP, was = before.things.get(t.id);
      // It catches up with where the rules have it in this picture, not with their last step: that would go down in steps
      const pose = m.after ? between(world.arena, was ? between(world.arena, was, t, frame.blend) : poseOf(t), at, left * left) : at;
      places.set(t.id, pose);
      return { ...t, ...pose };
    });
    return { ...frame, world: { ...world, things }, before: { ...before, things: places } };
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
      case 'hit': if (e.thrown) return this.ofPerson(e.who) ?? this.thrown(e, world, time);
      // falls through
      case 'block': return this.ofPerson(e.who) ?? (this.last[e.by]?.state === 'strike' ? this.begin(world, time, e.by, [[e.who, -1], ...(world.fighters[e.by]!.state === 'strike' ? [] : [[e.by, e.who] as const])]) : null);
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
    const l: Late = { left, since: 0, first: time, events: [], things: this.things, people: people.filter(([who]) => !this.ofPerson(who) && world.fighters[who]).map(([who, on]) => ({ was: this.last[who]!, on })) };
    this.late.push(l);
    return l;
  }

  private asTheyWere(frame: Frame): Frame {
    const { world, before } = frame, rest = restOf(frame), fighters = world.fighters.slice(), places = before.fighters.slice(), hidden = new Set<number>();
    for (const { people, since, first, events, things } of this.late) {
      for (const { was, on } of people) {
        const f: Fighter = { ...was, time: was.time + since + (was.phase && on < 0 ? first : 0) + rest };
        if (on >= 0) f.struck = [...was.struck, on];
        // The last punch: begins now, and goes on when they have got up from whoever is dead. The rules have them getting up already, and it goes by that
        // clock from the beginning. A blade is pulled out by a movement of its own, see `finish` in whole.ts.
        if (was.state === 'pin') {
          const now = world.fighters[was.id]!, kind = was.holds[now.hand];
          f.lasts = was.time + numbers.PIN.every;
          if (now.state === 'getup' && (!kind || strikeOf(kind).effect !== 'kill')) f.time = was.time + Math.max(rest, now.time);
        }
        fighters[was.id] = f;
        places[was.id] = was;
      }
      for (const e of events) if (e.type === 'drop') for (const t of world.things) if (t.id >= things && t.kind === e.kind && !hidden.has(t.id)) { hidden.add(t.id); break; }
    }
    return { ...frame, world: { ...world, fighters, things: hidden.size ? world.things.filter((t) => !hidden.has(t.id)) : world.things }, before: { ...before, fighters: places } };
  }
}
const near = ({ arena }: World, a: { x: number; y: number }, b: { x: number; y: number }): boolean => { const [dx, dy] = wrapDeltaIn(arena, a.x - b.x, a.y - b.y); return dx * dx + dy * dy < 1; };
const flies = (t: Thing): boolean => t.mode === 'air' && !t.falls;
/** Seconds that it is behind: more, the closer it is to somebody who has not thrown it */
function lag({ arena, fighters }: World, t: Thing): number {
  let far = CLOSE;
  for (const f of fighters) {
    if (f.state === 'dead' || (f.id === t.owner && !t.crossed)) continue;
    const [dx, dy] = wrapDeltaIn(arena, f.x - t.x, f.y - t.y);
    far = Math.min(far, Math.sqrt(dx * dx + dy * dy));
  }
  const near = Math.min(1, (CLOSE - far) / (CLOSE - 0.7));
  return (near * near * (3 - 2 * near) * BEHIND) / Math.max(1, Math.sqrt(t.vx * t.vx + t.vy * t.vy));
}
