/**
 * Weapons on the ground, in the air, stuck in walls, and what comes down from the stands. The view calls show() for every picture,
 * between begin() and end() of its pen and its flat pictures. Nothing here changes the rules, it only remembers when it saw what.
 */
import { Color, Matrix4, Vector3, type Object3D } from 'three/webgpu';
import { numbers, restOf, turnTo, WEAPONS, wrapDeltaIn, type Arena, type Frame, type Person, type Stone, type Thing, type World } from '../../sim';
import type { Pen } from '../pen';
import type { Quads } from '../quads';
import { CHEST } from '../fighter/bones';
import { blended } from '../space';
import { AHEAD, isShield, SHAPES, slotOf } from './kinds';
import { bounced, falling, lot, lying, matrixOf, tremble, type Pose } from './pose';
import { Rims } from './rim';
import { GOES, GOES_IN, goesInto, stuckAt, type Body, type Stuck } from './stuck';
import { Trail } from './trail';

export { heldModel } from './held';
export { slotOf } from './kinds';

export interface Tools {
  pen: Pen;                                         // solid things
  ground: Quads;                                    // flat on the sand, below everything
  air: Quads;                                       // trails and glints, above it
  on?(t: Thing): Matrix4 | null;                    // where it lies if not on the sand: on a lift
}

/** What belongs to nobody: undyed leather */
const NOBODY = new Color(0.1, 0.058, 0.036), RIM = new Color(2.6, 2.1, 1.25), GLINT = new Color(2.2, 1.9, 1.35), DARK = new Color(0.02, 0.012, 0.008);
const FROM = 15;                                    // so high something from the stands begins
/** A glint lasts so long and comes about so often, in seconds */
const SHINE = 0.45, EVERY = 3.6;
/** When too much lies around the rules take something away: within so many seconds the sand swallows it, so many metres deep */
const SINKS = 0.6, DEEP = 0.12;
/** Metres: whoever took something was no further away */
const NEAR = 2.5;

/** A spear that a shield throws back turns around in the air within about so many seconds. More radians than that at once are no bend of its way. */
const TURNS_BACK = 0.04, THROWN_BACK = 0.8;

interface Memory {
  kind: Thing['kind'];
  seen: number;                                     // the picture in which it was there last
  mode: Thing['mode'];
  since: number;                                    // time of the rules at which this mode began
  spin: number;                                     // what was left of the turn when it landed
  upright: boolean;                                 // came down from the stands and stands in the sand
  owned: number;                                    // 1: in the colour of who threw it, 0: nobody's
  color: Color;
  trail: Trail;
  thing: Thing;                                     // as it was last
  lay: Matrix4;                                     // where it was drawn last
  gone: number;                                     // so many seconds ago it was taken away, -1: it is still there, or in a hand
  angle: number;                                    // in the last picture, not brought back into one turn
  owes: number;                                     // so far it still has to turn, radians
  crossed: number;                                  // edges since the throw
  drawn: Matrix4 | null;                            // how it flew in the last picture
  turned: { pitch: number; roll: number };           // and how it was turned then, within half a turn
  stuck: Stuck | null;                              // in a body
  hit: number;                                      // where it flew when it bounced off somebody, radians. NaN: it has not
}

export class Things {
  private readonly rims: Rims;
  private memories = new Map<number, Memory>();
  private colors: Color[] = [];
  private pictures = 0;
  private last = 0;
  /** Where spears from the stands have come down since the last picture */
  private landed: { x: number; y: number }[] = [];
  private readonly pose: Pose = { x: 0, y: 0, z: 0, angle: 0, pitch: 0, roll: 0, pivot: 0 };
  private readonly matrix = new Matrix4();
  private readonly color = new Color();

  constructor(scene: Object3D) { this.rims = new Rims(scene); }

  begin(world: World, people: readonly Person[]): void {
    this.memories.clear();
    this.last = 0;
    this.colors = world.fighters.map((f) => new Color(people.find((p) => p.id === f.person)?.color ?? '#888888'));
  }

  /** bodies: of whom something can stick in, as they are in this picture */
  show(frame: Frame, tools: Tools, bodies: readonly (Body | undefined)[] = []): void {
    const { world, before, blend, events } = frame, rest = restOf(frame), now = world.step * numbers.STEP - rest, { arena } = world, passed = Math.max(0, now - this.last);
    this.last = now;
    this.pictures++;
    this.landed.length = 0;
    for (const e of events) if (e.type === 'stoneLands' && e.kind === 'spear') this.landed.push(e);
    this.rims.begin();
    this.bounces(world, events);
    for (const t of world.things) {
      const was = before.things.get(t.id), at = blended(arena, was, t, blend), height = was ? was.height + (t.height - was.height) * blend : t.height;
      const m = this.memoryOf(t, now);
      m.seen = this.pictures;
      if (t.owner >= 0) m.color.copy(this.colors[t.owner] ?? NOBODY);
      m.owned = t.owner >= 0 && t.mode === 'air' ? 1 : Math.max(0, m.owned - passed / 0.6);
      const body = GOES[t.kind] && bodies[t.into];
      if (body) this.inBody(t, m, at, height, now, passed, world, body, tools);
      else this.thing(t, m, at, height, now, rest, passed, arena, tools);
    }
    for (const s of world.stones) this.coming(s, rest, arena, tools);
    // Whatever is gone still fades away
    for (const [id, m] of this.memories) {
      if (!m.trail.empty) this.drawTrail(m, now, arena, tools);
      if (m.seen === this.pictures - 1 && m.mode !== 'air' && passed && !this.taken(m.thing, events, arena)) m.gone = 0;
      if (m.gone >= 0) this.sinks(m, passed, arena, tools);
      if (m.seen !== this.pictures && m.gone < 0 && m.trail.empty) this.memories.delete(id);
    }
    this.rims.end();
  }

  dispose(): void { this.rims.dispose(); }

  private taken(t: Thing, events: Frame['events'], arena: Arena): boolean {
    return events.some((e) => (e.type === 'pickup' && e.kind === t.kind && Math.hypot(...wrapDeltaIn(arena, e.x - t.x, e.y - t.y)) < NEAR) || (e.type === 'catch' && e.thing === t.id));
  }
  private sinks(m: Memory, passed: number, arena: Arena, { pen }: Tools): void {
    const part = (m.gone += passed) / SINKS, left = 1 - part * part;
    if (part >= 1) { m.gone = -1; return; }
    this.matrix.copy(m.lay).scale(middle.set(left, left, left));
    this.matrix.elements[13]! -= DEEP * part;
    pen.at(arena, m.lay.elements[12]! + arena.width / 2, m.lay.elements[14]! + arena.height / 2);
    this.solid(m.thing, m, 0, -1, { pen });
  }

  /** What only knocks down bounces off the body */
  private bounces(world: World, events: Frame['events']): void {
    for (const e of events) {
      if (e.type !== 'hit' || !e.thrown || e.kills) continue;
      const t = world.things.find((o) => o.falls > numbers.FALL.time - 0.1 && o.kind === e.kind && o.owner === e.by), m = t && this.memories.get(t.id);
      if (m) m.hit = e.angle;
    }
  }

  private memoryOf(t: Thing, now: number): Memory {
    let m = this.memories.get(t.id);
    if (!m) {
      const { landed } = this, upright = t.mode === 'ground' && t.kind === 'spear' && landed.some((e) => Math.hypot(e.x - t.x, e.y - t.y) < 0.6);
      m = { kind: t.kind, seen: 0, mode: t.mode, since: upright ? now : now - 10, spin: 0, upright, owned: 0, color: NOBODY.clone(), trail: new Trail(), thing: t, lay: new Matrix4(), gone: -1, angle: t.angle, owes: 0, crossed: 0, drawn: null, turned: { pitch: 0, roll: 0 }, stuck: null, hit: NaN };
      this.memories.set(t.id, m);
    }
    m.thing = t;
    m.gone = -1;
    if (m.mode !== t.mode) { m.mode = t.mode; m.since = now; }
    if (t.mode === 'air') { m.spin = t.spin; m.upright = false; }
    return m;
  }

  private thing(t: Thing, m: Memory, at: { x: number; y: number; angle: number }, height: number, now: number, rest: number, passed: number, arena: Arena, { pen, air, on }: Tools): void {
    const { kind } = t, p = this.pose, since = now - m.since;
    p.x = at.x - arena.width / 2;
    p.z = at.y - arena.height / 2;
    p.angle = at.angle;
    switch (t.mode) {
      case 'air': this.inAir(t, m, at, height, now, rest, passed, arena); break;
      case 'stuck':
        p.y = height;
        p.pivot = SHAPES[kind].pivot;
        p.pitch = -0.07 - lot(t.id, 3) * 0.06 + tremble(since, 9) * 0.5;
        p.roll = 0;
        p.angle += tremble(since, 9) + (lot(t.id, 4) - 0.5) * 0.12;
        break;
      case 'ground': this.onGround(t, m, since, p); break;
    }
    const lift = t.mode === 'ground' ? on?.(t) : null;
    if (lift) this.matrix.copy(lift); else matrixOf(kind, p, this.matrix);
    if (t.mode === 'air' && !t.falls) (m.drawn ??= new Matrix4()).copy(this.matrix);
    pen.at(arena, at.x, at.y);
    this.solid(t, m, now, t.mode === 'air' ? -1 : since, { pen, air });
  }
  /** In whoever has died of it */
  private inBody(t: Thing, m: Memory, at: { x: number; y: number; angle: number }, height: number, now: number, passed: number, { arena, fighters }: World, body: Body, { pen, air }: Tools): void {
    const { width, height: high } = arena, x = at.x - width / 2, z = at.y - high / 2, dead = fighters[t.into]!.state === 'dead';
    if (!m.stuck) {
      // It was drawn in the air one picture ago, and goes on from there: begun now, it would stand for a picture.
      // Whoever comes in late has not seen it fly: it came from where it lies now
      const flew = m.drawn && t.mode === 'air', chest = middle.setFromMatrixPosition(body.joint(CHEST)), way = flew ? Math.atan2(t.vy, t.vx) : Math.atan2(chest.z - z, chest.x - x);
      if (flew) nearer(m.drawn!, chest, width, high);
      m.stuck = goesInto(t.kind, t.id, { x, y: flew ? height : chest.y, z, way, angle: flew ? t.angle : way }, flew ? m.drawn : null, body, flew ? now - passed : now - 9, dead ? GOES_IN.there : GOES_IN.last);
      if (dead) m.stuck.died = flew ? now : now - 9;
    }
    if (dead && m.stuck.died < 0) m.stuck.died = now;
    stuckAt(t.kind, t.id, m.stuck, body, x, z, now, this.matrix);
    middle.setFromMatrixPosition(this.matrix);
    pen.at(arena, middle.x + width / 2, middle.z + high / 2);
    this.solid(t, m, now, t.mode === 'ground' ? now - m.since : -1, { pen, air });
  }
  /** Draws it where this.matrix says. free: for so many seconds it is there to be taken, below 0: it is not. */
  private solid(t: Thing, m: Memory, now: number, free: number, { pen, air }: Pick<Tools, 'pen'> & { air?: Quads }): void {
    const { kind } = t;
    if (m.gone < 0) m.lay.copy(this.matrix);
    pen.draw(slotOf(kind), this.matrix, this.color.copy(NOBODY).lerp(m.color, m.owned));
    if (free < 0) return;
    // Free to take: once it lies still it has a rim that breathes, everyone at another time
    if (free > 0.25) this.rims.draw(kind, this.matrix, this.color.copy(RIM).multiplyScalar((0.75 + 0.25 * Math.sin(now * 2.1 + t.id * 1.7)) * (kind === 'stone' ? 0.45 : 1)), pen.copies);
    if (air && kind !== 'stone') this.glint(t, now, air, pen);
  }

  private inAir(t: Thing, m: Memory, at: { x: number; y: number; angle: number }, height: number, now: number, rest: number, passed: number, arena: Arena): void {
    const { kind } = t, p = this.pose;
    if (t.falls) {
      const left = Math.min(1, (t.falls + rest) / numbers.FALL.time);
      falling(kind, t.id, height, left, p, m.turned);
      if (!Number.isNaN(m.hit)) bounced(kind, at.angle, m.hit, 1 - left, p);
      return;
    }
    p.y = height;
    p.pitch = kind === 'stone' ? now * 9 : 0;
    p.roll = kind === 'stone' ? now * 5 : 0;
    p.pivot = SHAPES[kind].pivot;
    m.turned = { pitch: turnTo(0, p.pitch), roll: turnTo(0, p.roll) };
    if (WEAPONS[kind].throw.way === 'point') {
      const turned = turnTo(m.angle, at.angle);
      if (m.trail.empty) m.owes = 0;
      else if (Math.abs(turned) > THROWN_BACK) m.owes -= turned;
      p.angle += m.owes;
      m.owes *= Math.exp(-passed / TURNS_BACK);
    }
    this.follow(t, m, at, height, now, arena);
  }

  private onGround(t: Thing, m: Memory, since: number, p: Pose): void {
    if (m.upright) {
      p.y = 0;
      p.pitch = 0.85 + tremble(since, 9) * 0.6;
      p.roll = 0;
      p.angle += tremble(since, 9);
      p.pivot = SHAPES[t.kind].tip - 0.14;
      return;
    }
    lying(t.kind, t.id, p);
    // It still slides round a little, and hops once
    p.angle += m.spin * 0.07 * (1 - Math.exp(-since / 0.07));
    if (since < 0.2) p.y += 0.07 * Math.sin((since / 0.2) * Math.PI);
  }

  /** Now and then the light runs over the blade, or over the boss of a shield */
  private glint(t: Thing, now: number, air: Quads, pen: Pen): void {
    const beat = (now + lot(t.id, 5) * EVERY) % EVERY;
    if (beat > SHINE) return;
    const way = beat / SHINE, { blade, tip } = SHAPES[t.kind], e = this.matrix.elements, strong = Math.sin(way * Math.PI);
    const far = isShield(t.kind) ? 0 : blade + (tip - blade) * (0.15 + 0.7 * way);
    // From the grip along the second column of the matrix: the way to the point
    const gx = e[12]! + e[4]! * far, gy = e[13]! + e[5]! * far + 0.16, gz = e[14]! + e[6]! * far;
    for (const [dx, dz] of pen.copies) air.facing('glint', gx + dx, gy, gz + dz, 0.55 * strong, 0.55 * strong, 0.5 + way * 0.5, GLINT, 0.9 * strong);
  }

  private follow(t: Thing, m: Memory, at: { x: number; y: number; angle: number }, height: number, now: number, arena: Arena): void {
    const { way } = WEAPONS[t.kind].throw, { pivot, blade, tip } = SHAPES[t.kind], turned = Math.PI * 2;
    // Without coming back into one turn, so that the arc goes the right way round
    const from = m.angle, angle = from + (at.angle - from) - turned * Math.round((at.angle - from) / turned);
    m.angle = angle;
    m.crossed = t.crossed;
    m.trail.add(now, at.x - arena.width / 2, height, at.y - arena.height / 2, angle, way === 'turning' ? from : angle, blade - pivot, tip - pivot, arena);
  }

  private drawTrail(m: Memory, now: number, arena: Arena, { air }: Tools): void {
    const { kind } = m, { way } = WEAPONS[kind].throw;
    const wide = kind === 'stone' ? 0.16 : way === 'disc' ? 0.42 : way === 'point' ? 0.19 : 0.2;
    m.trail.draw(air, now, { owner: m.color, crossed: m.crossed, turns: way === 'turning', wide, size: arena });
  }

  /** From the stands: first a shadow that gets smaller and darker and a ring that closes, then the thing itself */
  private coming(s: Stone, rest: number, arena: Arena, { pen, ground }: Tools): void {
    const left = Math.max(0, s.landsIn + rest), part = Math.min(1, left / numbers.STONE.shadow), radius = numbers.STONE.radius[s.kind];
    const x = s.x - arena.width / 2, z = s.y - arena.height / 2, wide = radius * 2 * (1.25 + part * 1.6), ring = radius * 2 * (1.1 + part * 2.2);
    const owner = this.colors[s.from] ?? RIM, spear = s.kind === 'spear', p = this.pose;
    pen.at(arena, s.x, s.y);
    for (const [dx, dz] of pen.copies) {
      ground.flat('disc', x + dx, 0.03, z + dz, wide, wide, 0, DARK, 0.95 - part * 0.5);
      ground.flat('thin', x + dx, 0.035, z + dz, ring, ring, 0, owner, 0.35 + 0.6 * (1 - part));
    }
    // It comes in from the nearer stand, above or below
    const side = z < 0 ? -1 : 1, high = FROM * part;
    p.x = x;
    p.y = high + 0.1;
    p.z = z + side * high * 0.22;
    p.angle = spear ? (-side * Math.PI) / 2 : 0;
    p.pitch = spear ? 1.35 : left * 11;
    p.roll = spear ? 0 : left * 7;
    p.pivot = spear ? SHAPES.spear.tip - AHEAD : 0;
    pen.draw(slotOf(s.kind), matrixOf(s.kind, p, this.matrix));
  }
}

const middle = new Vector3();
/** Through an edge of the arena it is not far: brings it to the side where the body is */
function nearer({ elements: e }: Matrix4, { x, z }: Vector3, width: number, height: number): void {
  e[12]! += Math.round((x - e[12]!) / width) * width;
  e[14]! += Math.round((z - e[14]!) / height) * height;
}
