/**
 * Looks for what is wrong with the movements of the gladiators, without a picture: plays every movement of the lab with the real
 * rules, 60 pictures per second, and measures with simple shapes around bones, blades and shields. npm run moves
 *
 * The shapes are a little thinner than the skin, so whatever only touches is fine.
 */
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { Landing } from '../src/landing';
import { numbers, remember, strikeOf, WEAPON_KINDS, WEAPONS, type Fighter, type WeaponKind, type World } from '../src/sim';
import { NAMES, PARENTS, RESTS } from '../src/view/fighter/bones';
import { createFighter, meetingOf, threatOf, type Figure } from '../src/view/fighter';
import { DEMOS, step, worldOf, type Demo, type Named } from '../src/view/fighter/lab';
import { hangsOn } from '../src/view/fighter/model';
import { armOver, neckOver, PERSON } from '../src/view/fighter/limits';
import { heldFor, JOY, waysWith } from '../src/view/fighter/moves/winning';
import { apart, BODY as BONES, HELMET, inBoard, RODS, type Stick } from '../src/view/fighter/shapes';

export { thrownReport } from './thrown';

// ---------------------------------------------------------------- what must not be in each other
const BODY = [...BONES, HELMET];
const part = (name: string): number => BODY.findIndex((p) => p.name === name);
/** What must not be in each other, and how much of it is flesh that gives way */
const PAIRS: readonly (readonly [number, number, number])[] = (() => {
  const all: [number, number, number][] = [], add = (a: string, b: string, soft = 0): void => { all.push([part(a), part(b), soft]); };
  for (const [a, b] of [['thigh', 'thigh'], ['shin', 'shin'], ['foot', 'foot'], ['toes', 'toes'], ['upper arm', 'upper arm'], ['lower arm', 'lower arm'], ['hand', 'hand']] as const) add(`${a} l`, `${b} r`);
  for (const [x, y] of ['lr', 'rl'] as const) {
    for (const [a, b] of [['thigh', 'shin'], ['shin', 'foot'], ['shin', 'toes'], ['foot', 'toes'], ['thigh', 'foot'], ['upper arm', 'lower arm'], ['upper arm', 'hand'], ['lower arm', 'hand']] as const) add(`${a} ${x}`, `${b} ${y}`);
    for (const trunk of ['hip', 'belly', 'chest', 'head']) for (const arm of ['lower arm', 'hand']) add(`${arm} ${x}`, trunk, 0.01);
    add(`upper arm ${x}`, 'belly', 0.02);
    add(`upper arm ${x}`, 'chest', 0.055);
    add(`upper arm ${x}`, 'head');
    for (const arm of ['upper arm', 'lower arm', 'hand']) add(`${arm} ${x}`, 'helmet', 0.01);
    for (const leg of ['shin', 'foot']) for (const trunk of ['hip', 'belly', 'chest', 'head']) add(`${leg} ${x}`, trunk, 0.02);
    for (const trunk of ['belly', 'chest', 'head']) add(`thigh ${x}`, trunk, 0.03);
    for (const side of [x, y]) for (const leg of ['thigh', 'shin', 'foot']) for (const arm of ['upper arm', 'lower arm', 'hand']) add(`${arm} ${x}`, `${leg} ${side}`, 0.01);
  }
  return all;
})();

/**
 * Corners of the skirt, around it at its hem and higher up, and the joints they hang on. As measured on the figure. skin: how thick a thigh is under it.
 */
const CLOTH = [
  { skin: 0.102, rings: [[0.712, 0.241, 0.216], [0.76, 0.232, 0.203], [0.81, 0.222, 0.194]] },
].flatMap(({ skin, rings }) => rings.flatMap(([y, wide, deep], row) => Array.from({ length: 24 }, (_, i) => {
  const at = new Vector3(wide! * Math.cos((i * Math.PI) / 12), y, 0.028 + deep! * Math.sin((i * Math.PI) / 12));
  return { at, skin, hem: !row, on: hangsOn(at.x, at.y, at.z) };
})));
const p1 = new Vector3(), p2 = new Vector3(), u = new Vector3(), v = new Vector3();

// ---------------------------------------------------------------- what is found
export const KINDS = ['limb', 'weapon', 'sand', 'slides', 'joint', 'turn', 'jump', 'cloth'] as const;
export type Kind = (typeof KINDS)[number];
/** What nobody sees: metres, metres per second for a foot, degrees, metres per second from one picture to the next */
export const FINE: Readonly<Record<Kind, number>> = { limb: 0.015, weapon: 0.015, sand: 0.02, slides: 0.35, joint: 0, turn: 22, jump: 3.5, cloth: 0.03 };
const UNIT: Readonly<Record<Kind, readonly [string, number]>> = { limb: ['cm', 100], weapon: ['cm', 100], sand: ['cm', 100], slides: ['m/s', 1], joint: ['degrees', 1], turn: ['degrees', 1], jump: ['m/s', 1], cloth: ['cm', 100] };
/** So much of it is as bad as so much of the others */
const BAD: Readonly<Record<Kind, number>> = { limb: 0.05, weapon: 0.06, sand: 0.05, slides: 1.5, joint: 25, turn: 15, jump: 6, cloth: 0.05 };
export interface Found { move: string; kind: Kind; what: string; most: number; at: number; long: number; bad: number }

/** So much of the quickness of an arm counts in a blow */
const BLOW = 0.35;
/** What a table of joints does not say: the ankle, and a bent knee that points away from the front of the hip */
const LIMITS = { foot: 75, kneeAway: 100 } as const;
const ARM_NAMES = { across: 'shoulder across', behind: 'shoulder behind', inwards: 'elbow turned out', outwards: 'elbow turned in', elbow: 'elbow', palmDown: 'lower arm, palm down', palmUp: 'lower arm, palm up', wristBend: 'wrist', wristSide: 'wrist to the side' } as const;
const qa = new Quaternion(), qb = new Quaternion(), DEG = 180 / Math.PI;

type Seen = (kind: Kind, what: string, much: number) => void;
class Watch {
  private readonly last = new Map<string, Vector3>();
  private readonly speed = new Map<string, Vector3>();
  private readonly turned: Quaternion[] = [];
  constructor(private readonly figure: Figure) {}
  private joint(i: number): Matrix4 { return (this.figure as unknown as { bones: { bones: { matrixWorld: Matrix4 }[] } }).bones.bones[i]!.matrixWorld; }
  private place(name: string, out: Vector3): Vector3 { return out.setFromMatrixPosition(this.joint(NAMES.indexOf(name))); }

  /** blow: a weapon goes through its blow, is just before it or has just hit. It is quick then and stops at once, as it should: only much more of that is wrong. */
  look(holds: readonly [WeaponKind | null, WeaponKind | null], state: string, time: number, speed: { far: number; way: number }, blow: boolean, all: Seen, dt: number): void {
    const seen: Seen = (kind, name, much) => all(kind, name, blow && (kind === 'turn' || kind === 'jump') && /arm|hand|elbow|Head/.test(name) ? much * BLOW : much);
    for (const s of BODY) { const m = this.joint(s.joint); s.a.copy(s.from).applyMatrix4(m); s.b.copy(s.to).applyMatrix4(m); }
    for (const [i, k, soft] of PAIRS) {
      const a = BODY[i]!, b = BODY[k]!, deep = a.r + b.r - soft - apart(a.a, a.b, b.a, b.b);
      if (deep > 0) seen('limb', `${a.name} in ${b.name}`, deep);
    }
    for (const s of BODY) { const deep = s.r - Math.min(s.a.y, s.b.y); if (deep > 0) seen('sand', s.name, deep); }
    this.weapons(holds, seen);
    // Whoever is dead lies on the sand, and not on an arm above it
    if (state === 'dead' && time > 0.8) seen('joint', 'hip above the sand', (this.place('pelvis', p1).y - 0.25) * 100);
    if (state !== 'dead' && state !== 'down') this.feet(state, seen, dt);
    this.joints(seen);
    this.cloth(seen);
    this.turns(seen);
    if (state === 'free' && speed.far > 3) this.steps(speed, seen);
    this.jumps(seen, dt);
  }
  private weapons(holds: readonly [WeaponKind | null, WeaponKind | null], seen: Seen): void {
    const [left, right] = holds, two = !!right && WEAPONS[right].hands === 2, lines: { side: number; a: Vector3; b: Vector3; r: number }[] = [];
    for (const side of [0, 1] as const) {
      const kind = holds[side];
      if (!kind || (two && !side)) continue;
      const m = this.figure.hands[side], mine = (s: Stick): boolean => /arm|hand/.test(s.name) && !/upper/.test(s.name) && (two || s.name.endsWith(side ? 'r' : 'l'));
      if (kind === 'roundShield' || kind === 'largeShield') {
        for (const s of BODY) if (!mine(s)) { const deep = inBoard(kind, m, s); if (deep > 0) seen('weapon', `${kind} in ${s.name}`, deep); }
        continue;
      }
      const [all, far] = RODS[kind];
      for (const [rods, own] of [[all, false], [far, true]] as const) for (const { a, b, r } of rods) {
        p1.copy(a).applyMatrix4(m);
        p2.copy(b).applyMatrix4(m);
        for (const s of BODY) {
          if (mine(s) !== own || (own && (two || s.name.startsWith('hand')))) continue;
          const deep = s.r + r - apart(p1, p2, s.a, s.b);
          if (deep > 0) seen('weapon', `${kind} in ${s.name}`, deep);
        }
        if (own) continue;
        lines.push({ side, a: p1.clone(), b: p2.clone(), r });
        const low = 0.005 - Math.min(p1.y, p2.y);
        if (low > 0) seen('sand', kind, low);
      }
    }
    for (const a of lines) for (const b of lines) if (a.side < b.side) { const deep = a.r + b.r - apart(a.a, a.b, b.a, b.b); if (deep > 0) seen('weapon', `${left} in ${right}`, deep); }
  }
  /** Whatever stands on the sand stays there */
  private feet(state: string, seen: Seen, dt: number): void {
    for (const x of ['l', 'r']) {
      const ball = this.place(`ball_${x}`, new Vector3()), was = this.last.get(`stands ${x}`);
      if (was && ball.y < 0.02 && was.y < 0.02 && state !== 'stagger') seen('slides', `foot ${x}`, Math.hypot(near(ball.x - was.x), near(ball.z - was.z)) / dt);
      this.last.set(`stands ${x}`, ball);
    }
  }
  /** The skirt hangs: where no thigh is near, its hem is not further out than in the model. And no thigh comes through it. */
  private cloth(seen: Seen): void {
    const hip = this.place('pelvis', new Vector3()), turn = qa.setFromRotationMatrix(this.joint(0)), up = new Vector3(0, 1, 0).applyQuaternion(turn).y, thighs = BODY.filter(({ name }) => name.startsWith('thigh')), { bones, boneInverses } = (this.figure as unknown as { bones: { bones: { matrixWorld: Matrix4 }[]; boneInverses: Matrix4[] } }).bones;
    const ahead = new Vector3(0, 0, -1).applyQuaternion(turn), way = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-ahead.x, -ahead.z));
    const lifted = thighs.map(({ a, b }) => b.clone().sub(a).normalize()).filter(({ x, z }) => Math.hypot(x, z) > 0.35);
    let through = 0, stands = 0;
    for (const { at, skin, hem, on } of CLOTH) {
      const now = p1.set(0, 0, 0);
      for (const [bone, w] of on) now.addScaledVector(p2.copy(at).applyMatrix4(boneInverses[bone]!).applyMatrix4(bones[bone]!.matrixWorld), w);
      const far = Math.min(...thighs.map(({ a, b }) => apart(now, p2.copy(now).setY(now.y + 0.001), a, b) - skin));
      through = Math.max(through, -far);
      const out = p2.copy(at).sub(RESTS[0]!).setY(0).applyQuaternion(way), most = out.length();
      // A thigh is near that is lifted towards this side
      if (!hem || up < 0.85 || lifted.some((to) => to.x * out.x + to.z * out.z > 0.26 * most * Math.hypot(to.x, to.z))) continue;
      stands = Math.max(stands, (now.x - hip.x) * (out.x / most) + (now.z - hip.z) * (out.z / most) - most);
    }
    seen('cloth', 'thigh through the skirt', through);
    seen('cloth', 'hem stands out', stands);
  }
  private bent(first: string, second: string, along: Vector3, along2 = along): number {
    return u.copy(along).transformDirection(this.joint(NAMES.indexOf(first))).angleTo(v.copy(along2).transformDirection(this.joint(NAMES.indexOf(second)))) * DEG;
  }
  private joints(seen: Seen): void {
    for (const [x, s] of [['l', -1], ['r', 1]] as const) {
      const over = (name: string, much: number, most: number): void => { if (much > most) seen('joint', `${name} ${x}`, much - most); };
      over('knee', this.bent(`thigh_${x}`, `calf_${x}`, DOWN), PERSON.knee);
      this.arm(x === 'l' ? 0 : 1, seen);
      over('foot', this.bent(`calf_${x}`, `foot_${x}`, DOWN), LIMITS.foot);
      // Seen from the hip: how far the thigh is up, and how far across to the other side
      const way = new Vector3().copy(DOWN).transformDirection(this.joint(NAMES.indexOf(`thigh_${x}`))).applyQuaternion(qa.setFromRotationMatrix(this.joint(0)).invert());
      const up = Math.atan2(-way.z, -way.y) * DEG;
      if (Math.hypot(way.y, way.z) > 0.5) { over('thigh forward', up, PERSON.hip.fore); over('thigh back', up < -120 ? 0 : -up, PERSON.hip.back); }
      // A knee that is bent never points behind the hip
      if (this.bent(`thigh_${x}`, `calf_${x}`, DOWN) > 25) {
        const hip = this.place(`thigh_${x}`, new Vector3()), leg = this.place(`foot_${x}`, new Vector3()).sub(hip).normalize(), knee = this.place(`calf_${x}`, new Vector3()).sub(hip);
        knee.addScaledVector(leg, -knee.dot(leg));
        const front = new Vector3(0, 0, -1).applyQuaternion(qa.setFromRotationMatrix(this.joint(0)));
        front.addScaledVector(leg, -front.dot(leg));
        if (front.length() > 0.4) over('knee backwards', front.angleTo(knee) * DEG, LIMITS.kneeAway);
      }
      const aside = Math.asin(Math.max(-1, Math.min(1, way.x * s))) * DEG;
      over('thigh across', -aside, PERSON.hip.across);
      over('thigh out', aside, PERSON.hip.out);
    }
    const { yaw, pitch, side } = neckOver(this.turn('spine_03', qa), this.turn('Head', qb));
    for (const [name, much] of [['neck around', yaw], ['neck', pitch], ['neck to the side', side]] as const) if (much > 0) seen('joint', name, much);
  }
  private turn(name: string, out: Quaternion): Quaternion { return out.setFromRotationMatrix(this.joint(NAMES.indexOf(name))); }
  private arm(side: 0 | 1, seen: Seen): void {
    const x = side ? 'r' : 'l', chest = this.turn('spine_03', qa), { over } = armOver(side, chest, this.turn(`upperarm_${x}`, new Quaternion()), this.turn(`lowerarm_${x}`, new Quaternion()), this.turn(`hand_${x}`, qb));
    for (const [key, name] of Object.entries(ARM_NAMES)) { const much = over[key as keyof typeof over]; if (much > 0) seen('joint', `${name} ${x}`, much); }
    // How far the hand is beyond the middle of the chest, in centimetres
    const far = this.place(`hand_${x}`, new Vector3()).sub(this.place('spine_03', p1)).applyQuaternion(qa.invert()).x * (side ? -1 : 1);
    if (far > PERSON.reach) seen('joint', `hand far across ${x}`, (far - PERSON.reach) * 100);
  }
  /** How far a joint turns against the one before it from one picture to the next */
  private turns(seen: Seen): void {
    for (let i = 1; i < NAMES.length; i++) {
      const now = new Quaternion().setFromRotationMatrix(this.joint(PARENTS[i]!)).invert().multiply(qa.setFromRotationMatrix(this.joint(i))), was = this.turned[i];
      if (was) seen('turn', NAMES[i]!.replace('_', ' '), now.angleTo(was) * DEG);
      this.turned[i] = now;
    }
  }
  /** Whoever walks with a weapon goes low: how high the knee is, for each direction */
  private steps({ way }: { way: number }, seen: Seen): void {
    const where = Math.abs(way) < 60 ? 'forward' : Math.abs(way) > 120 ? 'back' : 'sideways', most = where === 'forward' ? 58 : 42;
    for (const x of ['l', 'r']) {
      const up = Math.acos(Math.max(-1, Math.min(1, -u.copy(DOWN).transformDirection(this.joint(NAMES.indexOf(`thigh_${x}`))).y))) * DEG;
      seen('joint', `knee high, ${where}`, up - most);
    }
  }
  /** Seen from the hip: how suddenly something is quicker, slower or goes elsewhere */
  private jumps(seen: Seen, dt: number): void {
    const hip = this.place('pelvis', p1);
    for (const name of ['Head', 'hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'pelvis']) {
      const at = this.place(name, new Vector3());
      if (name !== 'pelvis') at.sub(hip); else at.set(0, at.y, 0);
      const was = this.last.get(name), speed = was && at.clone().sub(was).divideScalar(dt), before = this.speed.get(name);
      if (speed && before) seen('jump', name.replace('lowerarm', 'elbow').replace('calf', 'knee').replace('_', ' '), speed.distanceTo(before));
      if (speed) this.speed.set(name, speed);
      this.last.set(name, at);
    }
  }
}
const DOWN = new Vector3(0, -1, 0);
/** When what is thrown leaves the hand */
const leaves = (f: Fighter): number => (f.phase === 'windup' && f.holds[f.hand] ? WEAPONS[f.holds[f.hand]!].throw.windup : f.lasts - numbers.THROW.recover);
/** Through an edge of the arena it is not far */
const near = (d: number): number => d - 12 * Math.round(d / 12);

const ARENA = { width: 12, height: 12 };
/** Plays one of them and says what is wrong, the first gladiator only */
export function look({ id, length, what }: Named, every = 1): Found[] {
  const world = worldOf(what), figures = world.fighters.map(() => createFighter('#ffffff')), watch = new Watch(figures[0]!), landing = new Landing(), found = new Map<string, Found>();
  // Everybody breathes from another moment on. Here always from the same one, so that two runs say the same.
  for (const figure of figures) (figure as unknown as { breath: number }).breath = 0;
  const steps = Math.round(length / numbers.STEP);
  let struck = -1, sat = -1;
  for (let i = 0; i < steps; i++) {
    const before = remember(world);
    step(what, world);
    // Whoever is hit is drawn as they were until the weapon is there
    const { world: shown, meets = new Map() } = landing.next({ world, before, blend: 1, slow: 1, seconds: numbers.STEP, events: world.events }) as { world: World; meets?: Map<number, never> }, now = (i + 1) * numbers.STEP;
    shown.fighters.forEach((f, k) => {
      const o = shown.fighters[1 - k];
      figures[k]!.show(f, { x: f.x, z: f.y, turn: -f.angle - Math.PI / 2, rise: 0 }, numbers.STEP, 0, {
        wins: what.wins && !k ? { way: what.wins, since: now } : null, other: figures[f.other], enemy: o ? -Math.atan2(o.y - f.y, o.x - f.x) - Math.PI / 2 : null, meets: meetingOf({ ...ARENA, id: 'lab', walls: [], columns: [], places: [], boxes: [] }, meets, shown.fighters, k, f),
        threat: threatOf({ ...ARENA, id: 'lab', walls: [], columns: [], places: [], boxes: [] }, meets, shown.fighters, k),
      });
    });
    if (i % every) continue;
    const f = shown.fighters[0]!;
    if (f.state === 'strike' && (f.phase === 'active' || (f.phase === 'windup' && f.time > strikeOf(f.holds[f.hand]).windup - 0.05) || (meets as Map<number, unknown>).has(0))) struck = now;
    if (f.state === 'pin') sat = now;
    const blow = now - struck < 0.12 || (f.state === 'throw' && Math.abs(f.time - leaves(f)) < 0.14) || f.state === 'pin' || now - sat < 0.17;
    const right = -f.vx * Math.sin(f.angle) + f.vy * Math.cos(f.angle), fore = f.vx * Math.cos(f.angle) + f.vy * Math.sin(f.angle);
    watch.look(what.wins ? heldFor(f.holds, what.wins) : f.holds, f.state, f.time, { far: Math.hypot(f.vx, f.vy), way: Math.atan2(right, fore) * DEG }, blow, (kind, name, much) => {
      const over = much - FINE[kind];
      if (over <= 0) return;
      const key = `${kind} ${name}`, there = found.get(key) ?? { move: id, kind, what: name, most: 0, at: 0, long: 0, bad: 0 };
      if (much > there.most) { there.most = much; there.at = now; }
      there.long += numbers.STEP * every;
      there.bad = ((there.most - FINE[kind]) / BAD[kind]) * (kind === 'jump' || kind === 'turn' ? 1 : Math.min(1, 0.4 + there.long * 4));
      found.set(key, there);
    }, numbers.STEP * every);
  }
  return [...found.values()];
}

// ---------------------------------------------------------------- everything that can be held
const LIGHT = [null, ...WEAPON_KINDS.filter((k) => WEAPONS[k].hands === 1)], HEAVY = WEAPON_KINDS.filter((k) => WEAPONS[k].hands === 2);
const HOLDS: readonly (readonly [WeaponKind | null, WeaponKind | null])[] = [...LIGHT.flatMap((l) => LIGHT.map((r) => [l, r] as const)), ...HEAVY.map((k) => [k, k] as const)];
const UP = -Math.PI / 2;
/** The lab shows twelve pairs. These are all of them, for what is done with whatever one has. */
export const PAIRED: readonly Named[] = HOLDS.flatMap((holds) => {
  const name = holds[0] === holds[1] ? `${holds[0] ?? 'fists'}${holds[0] && WEAPONS[holds[0]].hands === 1 ? 's' : ''}` : `${holds[0] ?? 'nothing'}+${holds[1] ?? 'nothing'}`;
  const one = (id: string, length: number, what: Demo): Named => ({ id: `${id}-${name} (both hands)`, length, what: { holds, ...what } });
  const walks = (t: number): { moveX: number; moveY: number; lookX: number; lookY: number } => { const a = UP + (Math.floor(t / 0.8) * Math.PI) / 4; return { moveX: Math.cos(a), moveY: Math.sin(a), lookX: 0, lookY: -1 }; };
  return [
    one('roll', 1.2, { press: (t) => ({ moveY: -1, lookY: -1, roll: t > 0.2 && t < 0.25 }) }), one('walk', 6.4, { press: walks }),
    one('strike right', 1.5, { press: (t) => ({ lookY: -1, hand: [false, t > 0.3 && t < 1.1 && t % 0.5 < 0.05] }) }), one('strike left', 1.5, { press: (t) => ({ lookY: -1, hand: [t > 0.3 && t < 1.1 && t % 0.5 < 0.05, false] }) }),
    one('guard', 1.4, { press: (t) => ({ lookY: -1, block: t > 0.2 && t < 1 }) }),
    ...(holds.some(Boolean) ? [one('throw', 1.2, { press: (t) => ({ lookY: -1, throw: t > 0.18 && t < 0.24 }) })] : []),
    ...[...waysWith(holds, true), 'joy' as const].map((way) => one(`win-${way}`, way === 'joy' ? JOY : 2.4, { wins: way })),
  ];
});
export const ALL: readonly Named[] = [...DEMOS, ...PAIRED];

export const worst = (all: readonly Found[]): Found[] => [...all].sort((a, b) => b.bad - a.bad);
export function line({ move, kind, what, most, at, long, bad }: Found): string {
  const [unit, times] = UNIT[kind];
  return `${bad.toFixed(1).padStart(5)}  ${move.padEnd(38)} ${at.toFixed(2).padStart(5)} s  ${kind.padEnd(7)} ${what.padEnd(28)} ${(most * times).toFixed(1).padStart(5)} ${unit}, for ${long.toFixed(2)} s`;
}
/** The same thing in the same movement with something else in the hands is one line */
export function report(all: readonly Found[], most: number): string {
  const sum = KINDS.map((kind) => { const of = all.filter((f) => f.kind === kind); return `${kind}: ${of.length} places, together ${of.reduce((n, f) => n + f.bad, 0).toFixed(0)}`; });
  const rows = new Map<string, Found[]>();
  for (const f of worst(all)) { const key = `${f.move.split('-')[0]!} ${f.kind} ${f.what.replace(/^(\w+) in /, '')}`, row = rows.get(key); if (row) row.push(f); else rows.set(key, [f]); }
  return [...[...rows.values()].slice(0, most).map(([f, ...more]) => line(f!) + (more.length ? `, and ${more.length} more` : '')), '', ...sum].join('\n');
}
