/**
 * What a gladiator does with their body. Every picture: legs and carried weapons from how they walk, then the movement of the
 * state over it, then a short blend from the last pose, then knees and bones.
 */
import { Color, MathUtils, Matrix4, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { numbers, strikeOf, WEAPONS, type Fighter, type HandSide, type WeaponKind } from '../../sim';
import { ARM, CHEST, frame, gripAt, HEAD, LEG, NAMES, OFFSETS, PARENTS, RESTS, SKIRT, turned } from './bones';
import { beats, clipOf, timeAt, type Beat } from './clips';
import { Legs, type Place } from './legs';
import { makeBones, makeMesh } from './model';
import { EMPTY, FISTS, MOVES } from './moves';
import { ARM_SIZE, ARMS, FEET, FOOT, mirrorArm, mix, mixArm, mixFeet, newPose, sample, spin, turnOf, type Clip, type Pose } from './pose';
import { Reel } from './reel';
import { solve, type Hand, type Move } from './solve';
import { Swing } from './swing';
import { Whole } from './whole';

export interface Spot extends Place { rise: number }
/** Everything that is not in the state of the fighter */
export interface Scene {
  wins?: boolean;
  /** Where the nearest enemy is, radians as `turn`: whoever stands or walks looks there */
  enemy?: number | null;
  other?: Figure;                                   // of the one below or above, `f.other`: they fit together then
}

const RAD = MathUtils.DEG2RAD, { clamp, smoothstep } = MathUtils, SIDES: readonly HandSide[] = [0, 1];
const isTwo = (kind: WeaponKind | null): boolean => !!kind && WEAPONS[kind].hands === 2;
const isShield = (kind: WeaponKind | null): boolean => !!kind && !!WEAPONS[kind].shield;

// ---------------------------------------------------------------- how somebody stands, for the arms that carry something
const STAND_HIP = [-28, 5, 0] as const, STAND_CHEST = [-6, 13, 0] as const;
const standing = (front: boolean, hand: Hand, kind: WeaponKind | null): Move => {
  const s = front ? -1 : 1, two = kind && MOVES[kind].second;
  return {
    length: 0.1, marks: [0, 0], tilt: kind ? MOVES[kind].tilt : undefined, hip: [[0, [0.02 * s, -0.04, 0.835], [STAND_HIP[0] * s, STAND_HIP[1], 0]]], chest: [[0, [STAND_CHEST[0] * s, STAND_CHEST[1], 0]]],
    head: [[0, [0, 3]]], right: [[0, hand]], left: two ? undefined : [[0, EMPTY.back]], second: two ? { below: two.below, elbow: [[0, two.elbow]] } : undefined,
    feet: [{ steps: [[0, 9, [-0.15, 0.24]]], yaw: [[0, 0]] }, { steps: [[0, 9, [0.17, -0.2]]], yaw: [[0, 0]] }],
  };
};
const arms = new Map<string, Pose>();
/** Both arms carrying this, solved for the right hand and mirrored for the left one. front: that shoulder is the one in front. */
function carried(kind: WeaponKind | null, side: HandSide, front: boolean, raised = false): Pose {
  const key = `${kind} ${side} ${front} ${raised}`, there = arms.get(key);
  if (there) return there;
  const moves = kind && MOVES[kind], place = front ? 'front' : 'back', hand = raised ? moves!.raise!.front : (moves ? moves.carry : EMPTY)[place];
  const clip = solve(standing(front, hand, kind)), pose = clip.poses[0]!, made = newPose();
  made.set(pose);
  if (!side && !isTwo(kind)) mirrorArm(made, pose, 1);
  arms.set(key, made);
  return made;
}

// ---------------------------------------------------------------- where a thing sits in the fist
const grips = new Map<string, Matrix4>();
/** From the hand joint to the thing: its grip at 0,0,0, a blade along +Y with the edge along +X, a shield with its face along -Z */
export function gripOf(kind: WeaponKind | null, side: HandSide): Matrix4 {
  const key = `${kind} ${side}`, there = grips.get(key);
  if (there) return there;
  const m = new Matrix4().makeTranslation(RESTS[ARM[side] + 3]!.clone().negate()).multiply(gripAt(side, kind ? MOVES[kind].tilt : 22)), handle = kind && MOVES[kind].handle;
  if (handle) {
    // Seen from the handle: Y towards the thumb, X where the face looks
    const up = handle === 'up' ? new Vector3(0, 1, 0) : new Vector3(0, 0, side ? 1 : -1), back = new Vector3(-1, 0, 0);
    m.multiply(new Matrix4().makeBasis(up.clone().cross(back), up, back));
  }
  grips.set(key, m);
  return m;
}

// ---------------------------------------------------------------- strikes and throws in the time of the rules
interface Act { clip: Clip; beats: readonly Beat[]; hand: HandSide }
const acts = new Map<string, Act>();
/** Of a throw the rules only know when it leaves the hand: in the middle of the blow, where the arm is quickest */
function throwBeats(clip: Clip, kind: WeaponKind): Beat[] {
  const { windup = numbers.THROW.windup } = WEAPONS[kind].throw as { windup?: number }, [blow, over] = clip.marks, leaves = (blow + over) / 2, rest = over - leaves;
  return beats({ ...clip, marks: [leaves, over] }, windup, rest, numbers.THROW.recover - rest);
}
export function actOf(kind: WeaponKind | null, throws: boolean, combo: number, hand: HandSide): Act {
  const moves = throws ? [MOVES[kind!].throw] : kind ? MOVES[kind].strikes : FISTS, n = combo % moves.length, side = isTwo(kind) ? 1 : hand, key = `${kind} ${throws} ${n} ${side}`;
  let act = acts.get(key);
  if (!act) {
    const clip = clipOf(moves[n]!), { windup, active, recover } = strikeOf(kind);
    acts.set(key, act = { clip, beats: throws ? throwBeats(clip, kind!) : beats(clip, windup, active, recover), hand: side });
  }
  return act;
}

const footTurn = new Quaternion(), qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), va = new Vector3(), vb = new Vector3(), vc = new Vector3(), vd = new Vector3(), m4 = new Matrix4(), ONE = new Vector3(1, 1, 1);
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
const BACK_OF_FOOT = SIDES.map((s) => RESTS[LEG[s] + 2]!.clone().sub(RESTS[LEG[s] + 3]!)), THIGH = OFFSETS[LEG[0] + 1]!.length(), CALF = OFFSETS[LEG[0] + 2]!.length();
/** The knee bends backwards: around this axis in the rest */
const HINGE = new Vector3(-1, 0, 0), restThigh = new Matrix4(), restCalf = new Matrix4();
frame(OFFSETS[LEG[0] + 1]!, HINGE, restThigh).transpose();
frame(OFFSETS[LEG[0] + 2]!, HINGE, restCalf).transpose();
const put = (pose: Pose, joint: number, q: Quaternion): void => { q.toArray(pose, turnOf(joint)); };
const get = (pose: Pose, joint: number, q: Quaternion): Quaternion => q.fromArray(pose, turnOf(joint));

const HURT = new Set(['stagger', 'down', 'dead']);
/** Seconds: until the weapon is in whoever it meets, until it goes on, until it has caught up. The other one waits as long as it takes to get there. */
const THERE = 0.034, RESTS_UNTIL = 0.095, ON = 0.22, WAIT = 0.034;
/** When the weapon is where the other one stands: a sweep in its middle, a thrust near its end */
const contact = ({ marks: [blow, over] }: Clip, kind: WeaponKind | null): number => blow + (over - blow) * (kind && strikeOf(kind).arc > 0.8 && !WEAPONS[kind].shield ? 0.5 : 0.85);
/** How long the last pose goes over into what comes now */
function fadeInto(f: Fighter, last: string, killed: boolean, over: boolean): number {
  if (over) return 0.25;
  if (killed || (last === 'pin' && f.state !== 'pin')) return 0.3;
  if (last === 'down' && f.state === 'roll') return 0.16;
  if (HURT.has(f.state)) return 0.07;
  return f.state === 'strike' || f.state === 'throw' || f.state === 'pin' ? 0.05 : 0.11;
}

export class Figure {
  /** Belongs into the scene as it is, at 0,0,0: the bones know where in the arena they are */
  readonly object = new Object3D();
  /** Where the things in the hands are, in the arena, as docs/style.md says where their origin is. For a heavy weapon: hands[1]. */
  readonly hands: [Matrix4, Matrix4] = [new Matrix4(), new Matrix4()];
  /** Where a helmet sits */
  readonly head = new Matrix4();
  /** The same for its crest, which swings */
  readonly crest = new Matrix4();
  ready = false;

  private readonly bones = makeBones();
  private readonly legs = new Legs();
  private readonly pose = newPose();
  private readonly walkPose = newPose();
  private readonly actPose = newPose();
  private readonly from = newPose();
  private fade = 1;
  private fadeTime = 0.1;
  private shown = false;
  private state = '';
  private time = 0;
  private held = '';
  private stance = 1;
  private hipYaw = 0;
  private raised = 0;
  private slow = { x: 0, z: 0 };                    // the speed a moment ago: whoever speeds up leans into it
  private breath = Math.random() * 6;
  private thrown: WeaponKind | null = null;
  private strike: { act: Act; kind: WeaponKind | null } | null = null;
  private readonly whole = new Whole();
  private readonly at: Spot = { x: 0, z: 0, turn: 0, rise: 0 };
  private readonly reel = new Reel();
  private wait = 0;                                 // whoever is hit stays so long as they were, until the weapon is there
  private struck = 0;                               // so many this strike has met
  private gaze = 0;
  private readonly skirt = new Swing(0.055, 0.3, 260, 11);
  private readonly comb = new Swing(0.11, 0.42, 420, 12);
  private met = { at: 0, clip: 0 };                 // when it met the last one, and how far the movement was
  private readonly turns = NAMES.map(() => new Quaternion());
  private readonly places = NAMES.map(() => new Vector3());

  constructor(color: Color) {
    void makeMesh(this.bones, color).then((mesh) => { this.object.add(mesh); this.ready = true; });
  }

  /** seconds: since the last picture, 0 while time stands still. blend: how far this picture is between the last two steps. */
  show(f: Fighter, spot: Spot, seconds: number, blend = 1, scene: Scene = {}): void {
    const { at } = this, before = at.turn;
    this.whole.notice(f, spot.turn, seconds, scene.other?.whole);
    at.x = spot.x;
    at.z = spot.z;
    at.rise = spot.rise;
    at.turn = this.whole.turn;
    if (seconds > 0 || !this.shown) this.think(f, at, before, seconds, Math.max(0, f.time - (1 - blend) * numbers.STEP), scene);
    this.place(f, at);
    this.swing(seconds);
    this.shown = true;
  }

  private think(f: Fighter, spot: Spot, before: number, seconds: number, time: number, scene: Scene): void {
    const held = `${f.holds[0]} ${f.holds[1]}`, state = `${f.state} ${f.hand} ${f.state === 'strike' ? f.combo : ''} ${this.whole.last}`, last = this.state.split(' ')[0] ?? '';
    if (!this.shown) { this.stance = this.wantedStance(f); this.legs.reset(spot, this.stance); }
    if (this.shown && (state !== this.state || f.time < this.time - 0.001)) this.changes(f, last, before);
    if (this.shown && state === this.state && held !== this.held && f.state !== 'throw') this.begin(0.14);
    this.state = state;
    this.held = held;
    this.time = f.time;
    this.breath += seconds;
    // The pose it comes from stays as it was in the arena while the body turns
    if (this.fade < 1 && before !== spot.turn) spin(this.from, before - spot.turn);
    this.reel.next(seconds, this.wait > 0);

    const speed = this.walk(f, spot, seconds, scene.enemy ?? null), act = this.act(f, time, seconds, scene);
    if (!act) this.pose.set(this.walkPose);
    else this.over(f, act, speed);
    if (this.fade < 1) {
      if (this.wait > 0) this.wait -= seconds; else this.fade = Math.min(1, this.fade + seconds / this.fadeTime);
      const e = this.fade * (2 - this.fade);
      mix(this.pose, this.from, this.pose, e);
    }
    // In a movement the feet belong to it. Afterwards they go on from where they are then.
    if (act && speed < 0.5) for (const side of SIDES) this.giveBack(side, spot);
  }
  /** A block that holds is felt as well. x, z: the way of the blow in the arena. */
  jar(f: Fighter, x: number, z: number): void { this.reel.jar(x, z, this.at.turn, f.hand); }
  /** Another state, or the same one again */
  private changes(f: Fighter, last: string, turn: number): void {
    const hurt = HURT.has(f.state) && !HURT.has(last) || f.state === 'dead' || f.state === 'stagger';
    // Whoever is thrown back in the middle of their own strike has met something: their weapon is seen there
    if (HURT.has(f.state) && last === 'strike' && this.strike) {
      const { act, kind } = this.strike;
      if (this.time > strikeOf(kind).windup - numbers.CLASH - numbers.STEP) sample(this.pose, act.clip, contact(act.clip, kind), act.hand);
    }
    this.begin(this.whole.last ? 0.04 : fadeInto(f, last, this.state.endsWith('true'), this.whole.turnsOver));
    this.wait = hurt ? WAIT : 0;
    this.struck = 0;
    if (f.state === 'stagger') this.reel.begin(f, turn);
  }
  private begin(seconds: number): void {
    this.from.set(this.pose);
    this.fade = 0;
    this.fadeTime = seconds;
  }

  /** 1: the left side in front, as for a weapon in the right hand. A shield is in front, a weapon behind. */
  private wantedStance(f: Fighter): number {
    if (f.state === 'raise') return f.hand ? -1 : 1;
    const [left, right] = f.holds;
    if (left && isTwo(left)) return MOVES[left].leads ? -1 : 1;
    if (isShield(right) && !isShield(left)) return -1;
    return left && !isShield(left) && !right ? -1 : 1;
  }

  /** Fills walkPose, gives how much of it is walking: 0 to 1 */
  private walk(f: Fighter, spot: Spot, seconds: number, enemy: number | null): number {
    const p = this.walkPose, speed = Math.hypot(f.vx, f.vy), moves = ['free', 'strike', 'raise', 'throw'].includes(f.state), w = moves ? smoothstep(speed, 0.3, 1.8) : 0, quick = 1 - Math.exp(-seconds * 14);
    this.stance = this.wantedStance(f);
    this.raised = clamp(this.raised + (f.state === 'raise' ? seconds : -seconds) * 14, 0, 1);
    // Seen from the body: forward and to the right
    const c = Math.cos(spot.turn), s = Math.sin(spot.turn), right = f.vx * c - f.vy * s, fore = -f.vx * s - f.vy * c;
    const way = Math.atan2(right, fore) / RAD, back = Math.abs(way) > (this.hipYaw * way > 0 ? 75 : 105), along = back ? way - Math.sign(way) * 180 : way;
    const hipWanted = MathUtils.lerp(STAND_HIP[0] * this.stance, -along * 0.62, w);
    this.hipYaw += (hipWanted - this.hipYaw) * quick;
    const kx = f.vx - this.slow.x, kz = f.vy - this.slow.z;
    this.slow.x += kx * (1 - Math.exp(-seconds * 9));
    this.slow.z += kz * (1 - Math.exp(-seconds * 9));
    const pushRight = kx * c - kz * s, pushFore = -kx * s - kz * c;

    const phase = f.walked / numbers.STRIDE, beat = Math.cos(Math.PI * phase) * w, sign = back ? -1 : 1, low = this.raised * (MOVES[f.holds[f.hand] ?? 'sword'].raise?.low ?? 0.07), breath = Math.sin(this.breath * 1.9) * (1 - w * 0.6), shift = (Math.sin(this.breath * 0.83) + 0.5 * Math.sin(this.breath * 0.37 + 1)) * (1 - w);
    const bob = Math.cos(2 * Math.PI * (phase - 0.2)) * w * Math.min(1, speed / 4);
    p[0] = 0.02 * this.stance * (1 - w) + 0.012 * beat + 0.022 * shift;
    p[1] = MathUtils.lerp(0.832, 0.872, w) - 0.03 * bob - low + breath * 0.006 - 0.006 * Math.abs(shift);
    p[2] = 0.04 * (1 - w) + 0.012 * shift * this.stance;
    const pitch = MathUtils.lerp(5, 5 + fore * 1.2, w) + pushFore * 1.6, roll = right * 1.1 * w + pushRight * 1.6, hipYaw = this.hipYaw - 8 * beat * sign;
    put(p, 0, turned(hipYaw + 1.6 * shift, pitch, roll + 1.4 * shift, qa));
    // The chest looks where the eyes look, whatever the hip does
    const chestYaw = MathUtils.lerp(-34 * this.stance, -13 * this.stance, w) + 9 * beat * sign - hipYaw, chestPitch = 13 - 3 * w + pushFore * 0.8 - breath * 2;
    put(p, 1, turned(chestYaw * 0.28, chestPitch * 0.28, 0, qa));
    put(p, 2, turned(chestYaw * 0.34, chestPitch * 0.34, 0, qa));
    put(p, 3, turned(chestYaw * 0.38, chestPitch * 0.38, 0, qa));
    this.reel.body(p);
    // Whoever is too far around is not looked at: the eyes stay in front
    const seen = enemy === null || this.reel.much ? 0 : Math.atan2(Math.sin(enemy - spot.turn), Math.cos(enemy - spot.turn)) / RAD, wanted = Math.abs(seen) > 120 ? 0 : clamp(seen, -62, 62);
    this.gaze += (wanted - this.gaze) * (1 - Math.exp(-seconds * 9));
    this.look(p, this.gaze + this.reel.yaw, 3 + this.reel.pitch + breath);
    for (const side of SIDES) this.carry(f, side, beat * sign, w);
    // Shoulders go up with the breath
    for (const side of SIDES) put(p, ARM[side], turned(0, 0, (side ? -2.2 : 2.2) * breath, qb).multiply(get(p, ARM[side], qa)));
    this.reel.arms(p);

    this.legs.next(spot, f.vx, f.vy, f.walked, spot.turn + this.hipYaw * RAD, this.stance, seconds);
    for (const side of SIDES) this.foot(p, side, spot);
    return w;
  }
  /** Turns neck and head so that the eyes look there, in degrees from the body */
  private look(p: Pose, yaw: number, pitch: number): void {
    get(p, 0, qb);
    for (let i = 1; i <= CHEST; i++) qb.multiply(get(p, i, qc));
    qb.invert().multiply(turned(yaw, pitch, 0, qa));             // the gaze against the chest
    qa.identity().slerp(qb, 0.45);
    put(p, 4, qa);
    put(p, HEAD, qa.invert().multiply(qb));
  }
  private carry(f: Fighter, side: HandSide, beat: number, w: number): void {
    const kind = f.holds[side], front = side === 0 ? this.stance > 0 : this.stance < 0, two = isTwo(kind), p = this.walkPose, at = ARMS[side];
    const arm = carried(kind, two ? 1 : side, two ? !!MOVES[kind!].leads : front);
    p.set(arm.subarray(at, at + ARM_SIZE), at);
    if (this.raised > 0 && kind && MOVES[kind].raise && side === f.hand) mixArm(p, p, carried(kind, side, front, true), side, this.raised * (2 - this.raised));
    const swing = (kind ? MOVES[kind].swings : 1) * beat * w * (side ? 1 : -1) * (1 - this.raised);
    if (!swing) return;
    // Against the leg of the same side, around the shoulder from left to right
    get(p, ARM[side], qa);
    qb.setFromAxisAngle(X, swing * 0.62);
    qc.copy(qa).invert().multiply(qb).multiply(qa);
    put(p, ARM[side] + 1, qc.multiply(get(p, ARM[side] + 1, qb)));
  }
  /** From the arena into the pose */
  private foot(p: Pose, side: HandSide, spot: Spot): void {
    const foot = this.legs.feet[side], i = FEET + side * FOOT, c = Math.cos(spot.turn), s = Math.sin(spot.turn), dx = foot.x - spot.x, dz = foot.z - spot.z, yaw = (foot.yaw - spot.turn) / RAD;
    turned(yaw, foot.heel, 0, qa);
    va.copy(BACK_OF_FOOT[side]!).applyQuaternion(qa);
    p[i] = dx * c - dz * s + va.x;
    p[i + 1] = foot.up + 0.015 + va.y;
    p[i + 2] = dx * s + dz * c + va.z;
    qa.toArray(p, i + 3);
    p[i + 7] = (foot.up > 0.01 ? -0.3 : -1) * foot.heel * RAD;
    const knee = (yaw + this.hipYaw) / 2 * RAD, wide = (side ? 1 : -1) * 0.12;
    p[i + 8] = -Math.sin(knee) + wide;
    p[i + 9] = 0;
    p[i + 10] = -Math.cos(knee);
  }
  private giveBack(side: HandSide, spot: Spot): void {
    const i = FEET + side * FOOT, p = this.pose, c = Math.cos(spot.turn), s = Math.sin(spot.turn);
    qa.fromArray(p, i + 3);
    va.copy(BACK_OF_FOOT[side]!).applyQuaternion(qa);
    const x = p[i]! - va.x, z = p[i + 2]! - va.z, up = p[i + 1]! - va.y - 0.015;
    vb.set(0, 0, -1).applyQuaternion(qa);
    this.legs.take(side, spot.x + x * c + z * s, spot.z - x * s + z * c, spot.turn + Math.atan2(-vb.x, -vb.z), up);
  }

  /** The movement of the state into actPose. null: only walking. */
  private act(f: Fighter, time: number, seconds: number, scene: Scene): Pick<Act, 'hand'> & { clip?: Clip } | null {
    const hand = this.whole.pose(this.actPose, f, time, seconds, !!scene.wins);
    if (hand !== null) return { hand };
    if (f.state !== 'strike' && f.state !== 'throw') return null;
    // What is thrown is not in the hand any more when it flies
    if (f.state === 'throw' && f.holds[f.hand]) this.thrown = f.holds[f.hand];
    const throws = f.state === 'throw', act = actOf(throws ? this.thrown : f.holds[f.hand], throws && !!this.thrown, f.combo, f.hand);
    const at = timeAt(act.beats, time);
    if (!throws) this.strike = { act, kind: f.holds[f.hand] };
    sample(this.actPose, act.clip, throws ? at : this.meets(f, act.clip, at, time), act.hand);
    return act;
  }
  /**
   * The rules find out whom a strike meets in the first moment of the active time, when the weapon has only begun its way. So
   * when it meets somebody it is there two pictures later, rests in them for a moment, and only then goes on, quicker.
   */
  private meets(f: Fighter, clip: Clip, at: number, time: number): number {
    if (f.struck.length > this.struck) this.met = { at: time, clip: at };
    this.struck = f.struck.length;
    const since = time - this.met.at;
    if (!this.struck || since > ON) return at;
    const there = Math.max(this.met.clip, contact(clip, f.holds[f.hand])), rests = there + 0.02 * smoothstep(since, THERE, RESTS_UNTIL);
    if (since < THERE) return this.met.clip + (there - this.met.clip) * (since / THERE);
    return rests + (Math.max(at, rests) - rests) * smoothstep(since, RESTS_UNTIL, ON);
  }
  /** The movement over the walking: feet go on walking if they do, and the other hand goes on holding what it holds */
  private over(f: Fighter, act: { hand: HandSide; clip?: Clip }, speed: number): void {
    const p = this.pose, other: HandSide = act.hand ? 0 : 1;
    p.set(this.actPose);
    if (speed > 0) {
      mixFeet(p, this.actPose, this.walkPose, speed);
      p[1]! += (Math.max(this.actPose[1]!, this.walkPose[1]! - 0.08) - p[1]!) * speed;
      p[0]! *= 1 - speed * 0.7;
      p[2]! *= 1 - speed * 0.7;
    }
    if (f.state !== 'roll' && !act.clip?.both && f.holds[other] && !isTwo(f.holds[other])) mixArm(p, p, this.walkPose, other, 0.85);
  }

  /** From the pose to the bones, in the arena */
  private place(f: Fighter, spot: Spot): void {
    const p = this.pose, { turns, places } = this;
    qa.setFromAxisAngle(Y, spot.turn);
    va.set(spot.x, spot.rise, spot.z);
    for (let i = 0; i < LEG[0]; i++) {
      const parent = PARENTS[i]!, q = get(p, i, turns[i]!), o = places[i]!;
      if (parent < 0) { q.premultiply(qa); o.set(p[0]!, p[1]!, p[2]!).applyQuaternion(qa).add(va); continue; }
      q.premultiply(turns[parent]!);
      o.copy(OFFSETS[i]!).applyQuaternion(turns[parent]!).add(places[parent]!);
    }
    // Mixing two poses that are far from each other can push a hand or the head into the sand: everything comes up then
    let deep = 0;
    for (let i = 0; i < LEG[0]; i++) deep = Math.max(deep, va.y + (i === HEAD ? 0.08 : 0.04) - places[i]!.y);
    if (deep > 0) for (let i = 0; i < LEG[0]; i++) places[i]!.y += deep;
    for (const side of SIDES) this.leg(side);
    const { bones } = this.bones;
    for (let i = 0; i < SKIRT; i++) bones[i]!.matrixWorld.compose(places[i]!, turns[i]!, ONE);
    for (const side of SIDES) this.hands[side].multiplyMatrices(bones[ARM[side] + 3]!.matrixWorld, gripOf(f.holds[side], side));
    this.head.multiplyMatrices(bones[HEAD]!.matrixWorld, HELMET);
  }
  /** The skirt comes after the hip, the crest after the head */
  private swing(seconds: number): void {
    const { skirt, comb } = this, hip = this.places[0]!, turn = this.turns[0]!;
    skirt.next(hip, seconds);
    // Only while it hangs. It turns around what lies across the way of the hem.
    const hangs = Math.max(0, va.set(0, 1, 0).applyQuaternion(turn).y), far = Math.hypot(skirt.x, skirt.z);
    qb.identity();
    if (far > 1e-4) qb.setFromAxisAngle(va.set(-skirt.z / far, 0, skirt.x / far), Math.min(0.4, far) * hangs);
    this.bones.bones[SKIRT]!.matrixWorld.compose(hip, qb.multiply(turn), ONE);
    comb.next(va.setFromMatrixPosition(this.head), seconds);
    // Seen from the helmet: the higher a hair is, the further it goes
    qa.setFromRotationMatrix(this.head).invert();
    va.set(comb.x, 0, comb.z).applyQuaternion(qa);
    const { x, z } = va;
    this.crest.copy(this.head).multiply(m4.set(1, x, 0, -x * ROOT, 0, 1, 0, 0, 0, z, 1, -z * ROOT, 0, 0, 0, 1));
  }
  /** Hip and ankle are given, the knee follows. qa and va: how the body stands in the arena. */
  private leg(side: HandSide): void {
    const p = this.pose, { turns, places } = this, i = FEET + side * FOOT, j = LEG[side], hip = places[j]!.copy(OFFSETS[j]!).applyQuaternion(turns[0]!).add(places[0]!);
    const ankle = places[j + 2]!.set(p[i]!, p[i + 1]!, p[i + 2]!).applyQuaternion(qa).add(va), pole = vb.set(p[i + 8]!, p[i + 9]!, p[i + 10]!).applyQuaternion(qa);
    // The ball of the foot never goes into the sand, whatever two poses are mixed
    vc.copy(OFFSETS[j + 3]!).applyQuaternion(footTurn.fromArray(p, i + 3).premultiply(qa));
    ankle.y = Math.max(ankle.y, va.y + 0.012 - Math.min(0, vc.y));
    const way = vc.copy(ankle).sub(hip), far = clamp(way.length(), 0.1, (THIGH + CALF) * 0.9985);
    way.normalize();
    ankle.copy(hip).addScaledVector(way, far);
    const c = clamp((THIGH * THIGH + far * far - CALF * CALF) / (2 * THIGH * far), -1, 1);
    pole.addScaledVector(way, -pole.dot(way)).normalize();
    const wide = THIGH * Math.sqrt(1 - c * c), knee = places[j + 1]!.copy(hip).addScaledVector(way, THIGH * c);
    // A knee that would be in the sand turns around the line from hip to ankle, as little as it takes
    vd.crossVectors(way, pole);
    const up = Math.hypot(pole.y, vd.y), need = (va.y + 0.05 - knee.y) / Math.max(1e-6, wide * up);
    if (pole.y < need * up) {
      const top = Math.atan2(vd.y, pole.y), a = top - Math.sign(top) * Math.acos(clamp(need, -1, 1));
      pole.multiplyScalar(Math.cos(a)).addScaledVector(vd, Math.sin(a));
    }
    knee.addScaledVector(pole, wide);
    // The hinge of the knee: across the way of the leg
    vd.crossVectors(pole, way);
    basis(vb.copy(knee).sub(hip), vd, m4).multiply(restThigh);
    turns[j]!.setFromRotationMatrix(m4);
    basis(vb.copy(ankle).sub(knee), vd, m4).multiply(restCalf);
    turns[j + 1]!.setFromRotationMatrix(m4);
    turns[j + 2]!.fromArray(p, i + 3).premultiply(qa);
    turns[j + 3]!.copy(turns[j + 2]!).multiply(qb.setFromAxisAngle(X, -p[i + 7]!));
    places[j + 3]!.copy(OFFSETS[j + 3]!).applyQuaternion(turns[j + 2]!).add(ankle);
  }
}
/** So high above the middle of the helmet the crest begins */
const ROOT = 0.1;
const HELMET = new Matrix4().makeTranslation(new Vector3(0, 1.7, -0.006).sub(RESTS[HEAD]!)), bx = new Vector3(), by = new Vector3(), bz = new Vector3();
/** frame() of bones.ts without garbage */
function basis(up: Vector3, to: Vector3, out: Matrix4): Matrix4 {
  by.copy(up).normalize();
  bz.crossVectors(to, by).normalize();
  bx.crossVectors(by, bz);
  return out.makeBasis(bx, by, bz);
}
