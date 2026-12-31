/** What events look like: dust, sparks, blood that flies and stays, arcs of strikes, marks at the feet, a short stop for a heavy hit. */
import { Color, Vector3, type Object3D } from 'three/webgpu';
import { numbers, strikeOf, wrapDeltaIn, WEAPONS, type Arena, type Fighter, type Frame, type GameEvent, type WeaponKind, type World } from '../sim';
import { openParts, type Side } from './arenas/edges';
import type { Eye } from './camera';
import { rimOf } from './colors';
import type { Ground } from './ground';
import { Quads, type Field } from './quads';
import { settings } from './settings';

const DUST = new Color(0.62, 0.43, 0.25), TROD = new Color(0.2, 0.115, 0.055), SPARK = new Color(3, 1.9, 0.8), WHITE = new Color(1, 0.96, 0.88), FIRE = new Color(2.4, 0.62, 0.1), FLAME = new Color(3.6, 1.9, 0.5), GATE = new Color(1.5, 1.1, 0.6);
/** In the air, fresh in the sand, and what it dries to at the rim */
const BLOOD = new Color(0.3, 0.008, 0.006), WET = new Color(0.115, 0.005, 0.004), DRY = new Color(0.075, 0.009, 0.006);
/** Seconds that the two of a heavy hit stand still, and in which they catch up */
const STOP = 0.05, CATCH_UP = 0.12;

interface Bit {
  field: Field; color: Color; x: number; y: number; z: number; vx: number; vy: number; vz: number;
  age: number; lasts: number; size: number; grows: number; alpha: number; falls: number; slows: number; long: number; turn: number; stains: number;
}
/** Something has gone through an open edge: both sides light up there for a moment */
interface Flash { along: 'x' | 'y'; at: number; age: number; color: Color }
interface Pose { x: number; y: number; angle: number }
interface Still { until: number; at: Pose; seen: Pose }

/** So high above the sand somebody bleeds */
const STANDING = [0.9, 1.4] as const, LYING = [0.2, 0.35] as const;

const roll = (from: number, to: number): number => from + Math.random() * (to - from);
/** The heavier, the more it shakes and the more dust there is */
const weightOf = (kind: WeaponKind | 'fist'): number => (kind === 'fist' ? 0.25 : Math.min(1, 0.3 + WEAPONS[kind].strike.windup * 2.2));

export class Effects {
  /** On the sand, below everybody, and in the air above it */
  readonly ground = new Quads({ most: 6000, order: 1 });
  readonly air = new Quads({ most: 1600, order: 2 });
  /** On top of everything, for a mark on a wall */
  readonly above = new Quads({ most: 4000, order: 3, hidden: false });
  private bits: Bit[] = [];
  private below = -1;                               // who was killed by the last blow from above
  private pools: { x: number; y: number; age: number; next: number; angle: number }[] = [];
  private stills: Still[] = [];
  private open: Side[] = [];
  private flashes: Flash[] = [];
  /** Where everybody and everything that flies was in the last picture */
  private places = new Map<string, { x: number; y: number }>();
  private real = 0;
  private arena!: Arena;
  private sand!: Ground;
  private colors: Color[] = [];
  /** Only for the dark ones, see colors.ts */
  private rims: (Color | null)[] = [];
  private share = 1;

  constructor(scene: Object3D, private readonly eye: Eye) { scene.add(this.ground.mesh, this.air.mesh, this.above.mesh); }

  begin(world: World, ground: Ground, colors: Color[]): void {
    this.arena = world.arena;
    this.sand = ground;
    this.colors = colors;
    this.rims = colors.map(rimOf);
    this.bits = [];
    this.open = openParts(this.arena);
    this.flashes = [];
    this.places.clear();
    this.pools = [];
    this.stills = world.fighters.map(() => ({ until: -1, at: { x: 0, y: 0, angle: 0 }, seen: { x: 0, y: 0, angle: 0 } }));
  }

  /** Before anything is drawn: what has happened since the last picture */
  first(frame: Frame, camera: Object3D, share: number): void {
    const { world, events, seconds, slow } = frame;
    this.real += seconds;
    this.share = share;
    this.ground.begin();
    this.above.begin();
    this.air.begin(camera);
    for (const e of events) this.happens(e, world);
    this.move(seconds * slow);
    this.edges(frame);
  }
  last(): void {
    for (const b of this.bits) this.drawBit(b);
    this.ground.end();
    this.above.end();
    this.air.end();
  }

  /** A heavy hit: the two stand still for a moment and then catch up. Only the picture, the rules go on. */
  held(who: number, now: Pose): Pose {
    const s = this.stills[who];
    if (!s) return now;
    if (this.real > s.until + CATCH_UP) return Object.assign(s.seen, now);
    const t = Math.max(0, (this.real - s.until) / CATCH_UP), [dx, dy] = wrapDeltaIn(this.arena, now.x - s.at.x, now.y - s.at.y);
    return Object.assign(s.seen, { x: now.x - dx * (1 - t), y: now.y - dy * (1 - t), angle: t < 0.5 ? s.at.angle : now.angle });
  }
  private stop(...who: number[]): void { for (const i of who) {
    const s = this.stills[i];
    if (s) { s.until = this.real + STOP; s.at = { ...s.seen }; }              // where they were seen, the rules have pushed them already
  } }

  /** The mark at the feet and the reach of a strike. x, z in the space of the picture. */
  fighter(f: Fighter, x: number, z: number, angle: number, height: number, copies: readonly (readonly [number, number])[]): void {
    const still = 1 - Math.min(1, this.eye.close * 3);
    if (f.state === 'dead' || height < -0.5 || !still) return;
    const color = this.colors[f.id]!, rim = this.rims[f.id], lies = f.state === 'down' || f.state === 'missed' || f.state === 'pinned', on = Math.max(0, height);
    for (const [dx, dz] of copies) {
      this.ground.flat('disc', x + dx, on + 0.034, z + dz, 1.9, 1.9, 0, color, (lies ? 0.2 : 0.5) * still);
      if (rim) this.ground.flat('rim', x + dx, on + 0.037, z + dz, 1.62, 1.62, angle, rim, (lies ? 0.35 : 0.9) * still);
      this.ground.flat('ring', x + dx, on + 0.04, z + dz, 1.62, 1.62, angle, color, (lies ? 0.35 : 0.95) * still);
      if (f.state === 'strike' && f.phase !== 'recover') this.reach(f, x + dx, on + 0.045, z + dz, angle);
    }
  }
  /** Where a strike will hit: comes up while they take a swing, bright for the moment in which it hits */
  private reach(f: Fighter, x: number, y: number, z: number, angle: number): void {
    const { windup, active, reach, arc } = strikeOf(f.holds[f.hand]), hits = f.phase === 'active', n = Math.max(2, Math.ceil(arc / 0.22));
    const strong = hits ? 0.42 * (1 - (f.time - windup) / active) : 0.05 + 0.2 * (f.time / windup), inner = hits ? reach * 0.45 : reach - 0.06;
    for (let i = 0; i < n; i++) {
      const a = angle - arc / 2 + (arc * i) / n, b = angle - arc / 2 + (arc * (i + 1)) / n;
      this.ground.strip(P0.set(x + Math.cos(a) * inner, y, z + Math.sin(a) * inner), P1.set(x + Math.cos(b) * inner, y, z + Math.sin(b) * inner),
        P2.set(x + Math.cos(a) * reach, y, z + Math.sin(a) * reach), P3.set(x + Math.cos(b) * reach, y, z + Math.sin(b) * reach), hits ? WHITE : this.colors[f.id]!, hits ? 0 : strong, strong);
    }
  }

  /** Where one can go through there lies a faint light on the sand, in pieces, so that it does not look like the end of the arena */
  private edges({ world, seconds }: Frame): void {
    const { width, height } = this.arena, still = 1 - Math.min(1, this.eye.close * 3);
    const seen = new Map<string, { x: number; y: number }>();
    const look = (key: string, { x, y }: { x: number; y: number }, color: Color): void => { this.through(this.places.get(key), { x, y }, color); seen.set(key, { x, y }); };
    for (const f of world.fighters) if (f.state !== 'dead') look(`f${f.id}`, f, this.colors[f.id]!);
    for (const t of world.things) if (t.mode === 'air') look(`t${t.id}`, t, this.colors[t.owner] ?? GATE);
    this.places = seen;
    for (const { along, low, from, to } of this.open) {
      const n = Math.max(1, Math.round((to - from) / 1.4)), each = (to - from) / n, line = low ? 0.07 : (along === 'x' ? height : width) - 0.07;
      for (let i = 0; i < n; i++) this.lie(along, from + (i + 0.5) * each, line, each * 0.62, 0.24, GATE, (0.13 + 0.05 * Math.sin(this.real * 1.6 + i * 0.7)) * still);
    }
    this.flashes = this.flashes.filter((f) => (f.age += seconds) < 0.5);
    for (const { along, at, age, color } of this.flashes) for (const line of [0.1, (along === 'x' ? height : width) - 0.1]) {
      const left = 1 - age / 0.5;
      this.lie(along, at, line, 1.6 + age * 3, 0.8, color, 0.9 * left * still);
      this.lie(along, at, line, 1.2 + age * 2, 0.3, WHITE, 0.9 * left * left * still);
    }
  }
  private lie(along: 'x' | 'y', at: number, line: number, long: number, wide: number, color: Color, alpha: number): void {
    const x = (along === 'x' ? at : line) - this.arena.width / 2, z = (along === 'x' ? line : at) - this.arena.height / 2;
    this.ground.flat('glow', x, 0.03, z, long, wide, along === 'x' ? 0 : Math.PI / 2, color, alpha);
  }
  private through(was: { x: number; y: number } | undefined, now: { x: number; y: number }, color: Color): void {
    if (!was) return;
    if (Math.abs(now.x - was.x) > this.arena.width / 2) this.flashes.push({ along: 'y', at: now.y, age: 0, color });
    if (Math.abs(now.y - was.y) > this.arena.height / 2) this.flashes.push({ along: 'x', at: now.x, age: 0, color });
  }

  /** Flames, without a memory: every picture somewhere else on their way up */
  burn(fires: readonly Vector3[]): void {
    fires.forEach(({ x, y, z }, n) => {
      this.air.facing('disc', x, y + 0.1, z, 0.95, 0.95, 0, FIRE, 0.28 + 0.05 * Math.sin(this.real * 13 + n));
      for (let i = 0; i < 5; i++) {
        const way = (this.real * (1.3 + i * 0.13) + i * 0.37 + n * 0.21) % 1, a = i * 2.4 + n;
        this.air.facing('puff', x + Math.cos(a + this.real * 2) * 0.09, y + way * 0.75, z + Math.sin(a + this.real * 3) * 0.09, 0.5 * (1 - way * 0.6), 0.5 * (1 - way * 0.6), a + way * 2, way < 0.4 ? FLAME : FIRE, Math.sin(way * Math.PI));
      }
    });
  }

  private happens(e: GameEvent, world: World): void {
    const x = e.x - this.arena.width / 2, z = e.y - this.arena.height / 2;
    switch (e.type) {
      case 'step': {
        const f = world.fighters[e.who]!, way = Math.atan2(f.vy, f.vx), side = Math.floor(f.walked / numbers.STRIDE) % 2 ? 0.13 : -0.13;
        this.sand.stamp('foot', e.x - Math.sin(way) * side, e.y + Math.cos(way) * side, 0.55, 0.55, way, TROD, 0.42);
        this.dust(x, z, 2, 0.5, 0.35);
        break;
      }
      case 'swing': if (e.kind !== 'fist' && WEAPONS[e.kind].hands === 2) this.dust(x, z, 4, 1.4, 0.45); break;
      case 'hit': {
        const heavy = weightOf(e.kind);
        this.stop(e.who, ...(e.thrown ? [] : [e.by]));
        this.eye.shake(e.kills ? 0.55 + heavy * 0.4 : heavy * 0.6);
        if (e.kills) this.bleed(e.x, e.y, e.angle, 1);
        else { this.dust(x, z, 7, 2, 0.6); if (e.kind !== 'fist') this.sparks(x, 1.2, z, e.angle, 3); }
        break;
      }
      case 'death': {
        // The last blow from above has no hit of its own
        const blunt = e.kind === 'fist' || e.kind === 'stone', lay = e.who === this.below;
        if (lay || blunt) this.bleed(e.x, e.y, e.angle, blunt ? 0.5 : 0.8, lay ? LYING : STANDING);
        this.below = -1;
        this.pools.push({ x: e.x + Math.cos(e.angle) * 0.35, y: e.y + Math.sin(e.angle) * 0.35, age: 0, next: 0.3, angle: roll(0, 6) });
        break;
      }
      case 'punch': this.dust(x, z, 3, 1, 0.4); this.eye.shake(0.16); if (e.left < 5) this.bleed(e.x, e.y, roll(0, 6.3), 0.12, LYING); this.below = e.left > 0 ? -1 : e.on; break;
      case 'clash': this.sparks(x, 1.2, z, 0, 16); this.stop(e.a, e.b); this.eye.shake(0.4); break;
      case 'block': this.sparks(x, 1.2, z, world.fighters[e.who]!.angle, e.perfect ? 20 : 9); this.stop(e.who); this.eye.shake(e.broken ? 0.7 : 0.3); break;
      case 'deflect': this.sparks(x, 1.2, z, 0, 14); this.eye.shake(0.35); break;
      case 'catch': this.bits.push(this.bit('thin', WHITE, x, 1.3, z, { lasts: 0.25, size: 0.4, grows: 5, alpha: 0.9 })); break;
      case 'wall': this.sparks(x, 1.2, z, 0, 6); this.dust(x, z, 5, 1.2, 0.4, 1); break;
      case 'land': this.dust(x, z, 3, 0.8, 0.4); this.sand.stamp('scuff', e.x, e.y, 0.9, 0.5, roll(0, 6), TROD, 0.5); break;
      case 'roll': {
        const { angle } = world.fighters[e.who]!;
        this.dust(x, z, 9, 1.7, 0.6);
        this.sand.stamp('scuff', e.x + Math.cos(angle) * 1.1, e.y + Math.sin(angle) * 1.1, 2.6, 0.75, angle, TROD, 0.75);
        break;
      }
      case 'down': this.dust(x, z, 14, 2.2, 0.75); this.eye.shake(0.25); this.sand.stamp('scuff', e.x, e.y, 1.7, 1.1, world.fighters[e.who]!.angle, TROD, 0.7); break;
      case 'jump': this.dust(x, z, 6, 1.5, 0.5); break;
      case 'lands': this.dust(x, z, 10, 1.8, 0.6); break;
      case 'box': this.dust(x, z, 18, 2.4, 0.8); break;
      case 'stoneLands': this.dust(x, z, 16, 2.6, 0.8); this.eye.shake(0.45); this.sand.stamp('disc', e.x, e.y, 0.9, 0.9, 0, TROD, 0.6); break;
      case 'roundStart': for (const f of world.fighters) this.dust(f.x - this.arena.width / 2, f.y - this.arena.height / 2, 7, 1.6, 0.6); break;
      default: break;
    }
  }

  private bit(field: Field, color: Color, x: number, y: number, z: number, more: Partial<Bit>): Bit {
    return { field, color, x, y, z, vx: 0, vy: 0, vz: 0, age: 0, lasts: 1, size: 0.3, grows: 0, alpha: 1, falls: 0, slows: 0, long: 1, turn: 0, stains: 0, ...more };
  }
  dust(x: number, z: number, count: number, speed: number, size: number, y = 0.12): void {
    for (let i = 0; i < Math.ceil(count * this.share); i++) {
      const a = roll(0, 6.3), v = speed * roll(0.3, 1);
      this.bits.push(this.bit('puff', DUST, x + Math.cos(a) * 0.15, y, z + Math.sin(a) * 0.15, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: roll(0.2, 0.7), lasts: roll(0.5, 1.1), size: size * roll(0.6, 1.2), grows: size * 1.1, alpha: 0.42, slows: 3.2, turn: roll(0, 6) }));
    }
  }
  private sparks(x: number, y: number, z: number, angle: number, count: number): void {
    this.bits.push(this.bit('glint', SPARK, x, y + 0.3, z, { lasts: 0.12, size: 0.5 + count * 0.05, turn: roll(0, 2) }));
    for (let i = 0; i < Math.ceil(count * this.share); i++) {
      const a = angle + roll(-1.6, 1.6) + (count > 9 ? roll(0, 6.3) : 0), v = roll(2, 7);
      this.bits.push(this.bit('streak', SPARK, x, y, z, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: roll(0, 3), lasts: roll(0.12, 0.32), size: 0.16, long: 2.4, falls: 9 }));
    }
  }
  /** In the direction of the hit. How much: 1 for a blade that kills. */
  private bleed(px: number, py: number, angle: number, much: number, [low, high]: readonly [number, number] = STANDING): void {
    const x = px - this.arena.width / 2, z = py - this.arena.height / 2;
    if (!settings.blood) { this.dust(x, z, 14 * much, 2.6, 0.7, 0.8); return; }
    for (let i = 0; i < Math.ceil(34 * much * Math.max(0.6, this.share)); i++) {
      const a = angle + roll(-0.5, 0.5) * roll(0.3, 1.6), v = roll(0.6, 5.5);
      this.bits.push(this.bit('streak', BLOOD, x, roll(low, high), z, { vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: roll(0.2, 3), lasts: 3, size: roll(0.09, 0.22), long: 1.8, falls: 9.8, alpha: 0.95, stains: roll(0.12, 0.42) }));
    }
    this.sand.stamp(this.splat(), px + Math.cos(angle) * 0.6 * much, py + Math.sin(angle) * 0.6 * much, 0.5 + 1.9 * much, 0.4 + 1.25 * much, angle, WET, 0.88);
  }
  private splat(): Field { return (['splat0', 'splat1', 'splat2'] as const)[Math.floor(Math.random() * 3)]!; }

  private move(time: number): void {
    const { width, height } = this.arena;
    for (const b of this.bits) {
      b.age += time;
      b.vy -= b.falls * time;
      const less = Math.exp(-b.slows * time);
      b.vx *= less; b.vy *= less; b.vz *= less;
      b.x += b.vx * time; b.y += b.vy * time; b.z += b.vz * time;
      b.size += b.grows * time;
      if (b.y > 0.02) continue;
      if (b.stains) {
        const way = Math.atan2(b.vz, b.vx), fast = Math.hypot(b.vx, b.vz);
        this.sand.stamp(fast > 1.5 ? 'streak' : 'splat1', b.x + width / 2, b.z + height / 2, b.stains * (1 + fast * 0.35), b.stains * (fast > 1.5 ? 1.6 : 1), way, WET, 0.8);
      }
      if (b.falls) b.age = b.lasts;
    }
    this.bits = this.bits.filter((b) => b.age < b.lasts).slice(-900);
    for (const p of this.pools) {
      p.age += time;
      if (p.age < p.next || !settings.blood) continue;
      // Grows for a while around whoever lies there, dark at the rim
      const size = 0.55 + p.age * 0.32;
      this.sand.stamp('pool', p.x, p.y, size * 1.14, size, p.angle, DRY, 0.6);
      this.sand.stamp('pool', p.x, p.y, size * 1.06, size * 0.92, p.angle, WET, 0.85);
      p.next += 0.35;
    }
    this.pools = this.pools.filter((p) => p.age < 3.4);
  }
  private drawBit(b: Bit): void {
    const left = 1 - b.age / b.lasts, alpha = b.alpha * (b.stains ? 1 : Math.min(1, left * 2) * (b.field === 'puff' ? Math.min(1, b.age * 12) : 1));
    // Along its way as it is seen from above
    const turn = b.long > 1 ? Math.atan2(-b.vz, b.vx) : b.turn, long = b.size * b.long * (b.long > 1 ? 1 + Math.hypot(b.vx, b.vz) * 0.12 : 1);
    this.air.facing(b.field, b.x, b.y, b.z, long, b.stains ? b.size * 1.6 : b.size, turn, b.color, alpha);
  }
}
const P0 = new Vector3(), P1 = new Vector3(), P2 = new Vector3(), P3 = new Vector3();
