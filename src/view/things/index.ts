/**
 * Weapons on the ground, in the air, stuck in walls, and what comes down from the stands. The view calls show() for every picture,
 * between begin() and end() of its pen and its flat pictures. Nothing here changes the rules, it only remembers when it saw what.
 */
import { Color, Matrix4, type Object3D } from 'three/webgpu';
import { numbers, WEAPONS, type Arena, type Frame, type Person, type Stone, type Thing, type World } from '../../sim';
import type { Pen } from '../pen';
import type { Quads } from '../quads';
import { blended } from '../space';
import { AHEAD, isShield, SHAPES, slotOf } from './kinds';
import { falling, lot, lying, matrixOf, tremble, type Pose } from './pose';
import { Rims } from './rim';
import { Trail } from './trail';

export { heldModel } from './held';
export { slotOf } from './kinds';

export interface Tools {
  pen: Pen;                                         // solid things
  ground: Quads;                                    // flat on the sand, below everything
  air: Quads;                                       // trails and glints, above it
}

/** What belongs to nobody: undyed leather */
const NOBODY = new Color(0.1, 0.058, 0.036), RIM = new Color(2.6, 2.1, 1.25), GLINT = new Color(2.2, 1.9, 1.35), DARK = new Color(0.02, 0.012, 0.008);
const FROM = 15;                                    // so high something from the stands begins
/** A glint lasts so long and comes about so often, in seconds */
const SHINE = 0.45, EVERY = 3.6;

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
  angle: number;                                    // in the last picture, not brought back into one turn
  crossed: number;                                  // edges since the throw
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

  show({ world, before, blend, events }: Frame, tools: Tools): void {
    const now = (world.step - 1 + blend) * numbers.STEP, { arena } = world, passed = Math.max(0, now - this.last);
    this.last = now;
    this.pictures++;
    this.landed.length = 0;
    for (const e of events) if (e.type === 'stoneLands' && e.kind === 'spear') this.landed.push(e);
    this.rims.begin();
    for (const t of world.things) {
      const was = before.things.get(t.id), at = blended(arena, was, t, blend), height = was ? was.height + (t.height - was.height) * blend : t.height;
      const m = this.memoryOf(t, now);
      m.seen = this.pictures;
      if (t.owner >= 0) m.color.copy(this.colors[t.owner] ?? NOBODY);
      m.owned = t.owner >= 0 && t.mode === 'air' ? 1 : Math.max(0, m.owned - passed / 0.6);
      this.thing(t, m, at, height, now, blend, arena, tools);
    }
    for (const s of world.stones) this.coming(s, blend, arena, tools);
    // Whatever is gone still fades away
    for (const [id, m] of this.memories) {
      if (!m.trail.empty) this.drawTrail(m, now, arena, tools);
      if (m.seen !== this.pictures && m.trail.empty) this.memories.delete(id);
    }
    this.rims.end();
  }

  dispose(): void { this.rims.dispose(); }

  private memoryOf(t: Thing, now: number): Memory {
    let m = this.memories.get(t.id);
    if (!m) {
      const { landed } = this, upright = t.mode === 'ground' && t.kind === 'spear' && landed.some((e) => Math.hypot(e.x - t.x, e.y - t.y) < 0.6);
      m = { kind: t.kind, seen: 0, mode: t.mode, since: upright ? now : now - 10, spin: 0, upright, owned: 0, color: NOBODY.clone(), trail: new Trail(), angle: t.angle, crossed: 0 };
      this.memories.set(t.id, m);
    }
    if (m.mode !== t.mode) { m.mode = t.mode; m.since = now; }
    if (t.mode === 'air') { m.spin = t.spin; m.upright = false; }
    return m;
  }

  private thing(t: Thing, m: Memory, at: { x: number; y: number; angle: number }, height: number, now: number, blend: number, arena: Arena, { pen, air }: Tools): void {
    const { kind } = t, p = this.pose, since = now - m.since;
    p.x = at.x - arena.width / 2;
    p.z = at.y - arena.height / 2;
    p.angle = at.angle;
    switch (t.mode) {
      case 'air': this.inAir(t, m, at, height, now, blend, arena); break;
      case 'stuck':
        p.y = height;
        p.pivot = SHAPES[kind].pivot;
        p.pitch = -0.07 - lot(t.id, 3) * 0.06 + tremble(since) * 0.5;
        p.roll = 0;
        p.angle += tremble(since) + (lot(t.id, 4) - 0.5) * 0.12;
        break;
      case 'ground': this.onGround(t, m, since, p); break;
    }
    const { x, z } = p;
    pen.at(arena, at.x, at.y);
    pen.draw(slotOf(kind), matrixOf(kind, p, this.matrix), this.color.copy(NOBODY).lerp(m.color, m.owned));
    if (t.mode === 'air') return;
    // Free to take: once it lies still it has a rim that breathes, everyone at another time
    if (since > 0.25) this.rims.draw(kind, this.matrix, this.color.copy(RIM).multiplyScalar((0.75 + 0.25 * Math.sin(now * 2.1 + t.id * 1.7)) * (kind === 'stone' ? 0.45 : 1)), pen.copies);
    if (kind !== 'stone') this.glint(t, now, x, p.y, z, air, pen);
  }

  private inAir(t: Thing, m: Memory, at: { x: number; y: number; angle: number }, height: number, now: number, blend: number, arena: Arena): void {
    const { kind } = t, p = this.pose;
    if (t.falls) { falling(kind, t.id, height, Math.min(1, (t.falls + (1 - blend) * numbers.STEP) / numbers.FALL.time), p); return; }
    p.y = height;
    p.pitch = kind === 'stone' ? now * 9 : 0;
    p.roll = kind === 'stone' ? now * 5 : 0;
    p.pivot = SHAPES[kind].pivot;
    this.follow(t, m, at, height, now, arena);
  }

  private onGround(t: Thing, m: Memory, since: number, p: Pose): void {
    if (m.upright) {
      p.y = 0;
      p.pitch = 0.85 + tremble(since) * 0.6;
      p.roll = 0;
      p.angle += tremble(since);
      p.pivot = SHAPES[t.kind].tip - 0.14;
      return;
    }
    lying(t.kind, t.id, p);
    // It still slides round a little, and hops once
    p.angle += m.spin * 0.07 * (1 - Math.exp(-since / 0.07));
    if (since < 0.2) p.y += 0.07 * Math.sin((since / 0.2) * Math.PI);
  }

  /** Now and then the light runs over the blade, or over the boss of a shield */
  private glint(t: Thing, now: number, x: number, y: number, z: number, air: Quads, pen: Pen): void {
    const beat = (now + lot(t.id, 5) * EVERY) % EVERY;
    if (beat > SHINE) return;
    const way = beat / SHINE, { blade, tip } = SHAPES[t.kind], e = this.matrix.elements, strong = Math.sin(way * Math.PI);
    const far = isShield(t.kind) ? 0 : blade + (tip - blade) * (0.15 + 0.7 * way) - middleOf(t);
    // Along the second column of the matrix: the way to the point
    const gx = x + e[4]! * far, gy = y + e[5]! * far + 0.16, gz = z + e[6]! * far;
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
    const wide = kind === 'stone' ? 0.16 : way === 'disc' ? 0.42 : way === 'point' ? 0.13 : 0.18;
    m.trail.draw(air, now, { owner: m.color, crossed: m.crossed, turns: way === 'turning', wide, size: arena });
  }

  /** From the stands: first a shadow that gets smaller and darker and a ring that closes, then the thing itself */
  private coming(s: Stone, blend: number, arena: Arena, { pen, ground }: Tools): void {
    const left = Math.max(0, s.landsIn + (1 - blend) * numbers.STEP), part = Math.min(1, left / numbers.STONE.shadow), radius = numbers.STONE.radius[s.kind];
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

/** Metres from the grip to the place that p.x and p.z mean */
const middleOf = ({ mode, kind }: Thing): number => mode === 'stuck' ? SHAPES[kind].pivot : (SHAPES[kind].tip + SHAPES[kind].pommel) / 2;
