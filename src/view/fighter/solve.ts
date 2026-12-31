/**
 * From key poses to joints. A movement is written down as a few poses with times: where hip, hands and feet are and how chest and
 * head are turned (Move). Here arms and legs are worked out from that, once when it is needed for the first time, not while playing.
 *
 * Places are [right, forward, up] in metres from the middle of the gladiator on the sand, turns are [yaw to the left, pitch
 * forward, roll to the right] in degrees. Everything is written for the right hand, see mirror() in pose.ts.
 */
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { HandSide } from '../../sim';
import { ARM, at, CHEST, frame, gripAt, HEAD, LEG, NAMES, OFFSETS, PARENTS, PELVIS, RESTS, turned } from './bones';
import { FEET, FOOT, newPose, turnOf, type Clip, type Pose } from './pose';
import { BODY } from './shapes';
import { Track, type Ease } from './track';

export type Three = readonly [number, number, number];
/** Where a hand is at a key. */
export interface Hand {
  p: Three;                                         // the grip
  d: Three;                                         // where the handle points, towards thumb and blade
  e: Three;                                         // where the edge looks: away from the wrist
  el: Three;                                        // where the elbow points
  seen?: 'body' | 'chest' | 'hip';                  // chest, hip: everything seen from there, p from the root of the collar bone
  bend?: number;                                    // how far the wrist may bend, in degrees. After that the blade gives way.
  round?: boolean;                                  // a shaft: the hand turns around it as the arm wants, and it stays where it is written
  free?: { twist: number; bend: number };           // an empty hand: goes on where the arm points
}
type Key<T extends unknown[]> = readonly [time: number, ...T] | readonly [time: number, ...T, Ease];
export interface Steps {
  /** Stands there from the first to the second time: [from, to, [right, forward]]. In between it swings. */
  steps: readonly (readonly [number, number, readonly [number, number]])[];
  lift?: number | readonly number[];                // how high it swings
  yaw: readonly (readonly [number, number])[];
  up?: readonly (readonly [number, number])[];      // what it stands on is so high above the sand
  heel?: readonly (readonly [number, number])[];    // degrees: how far the heel is up while the ball stands. Negative: on the heel.
}
export interface Move {
  length: number;
  marks: readonly [number, number];                 // the blow begins, the blow is over
  hip: readonly Key<[Three, Three]>[];
  chest: readonly Key<[Three]>[];                   // against the hip
  head: readonly (readonly [number, readonly [number, number]])[];  // yaw and pitch of the gaze, seen from the body
  gaze?: readonly (readonly [number, number])[];    // 1: the head looks where `head` says, 0: it goes along with the chest
  tilt?: number;                                    // of the handle in the fist, see gripAt()
  tiltLeft?: number;                                // the same for the left hand, if it holds something else
  right: readonly Key<[Hand]>[];
  exact?: boolean;                                  // the right arm is worked out for every picture, so the weapon takes no detours between the keys
  left?: readonly Key<[Hand]>[];
  /** The left hand holds the same handle, so far below the right one. elbow: where that one points. */
  second?: { below: number; elbow: readonly (readonly [number, Three])[] };
  feet: readonly [Steps, Steps];                    // left, right
  /** Feet in the air, seen from the hip: how much (0 to 1), and [time, right, forward, up from the hip joint, pitch] */
  air?: readonly [Air, Air];
  sand?: readonly (readonly [number, number])[];    // 1: the hip is as high as it must be for the body to lie on the sand
}
export interface Air { much: readonly (readonly [number, number])[]; places: readonly (readonly [number, number, number, number, number])[] }

/** Short ways to write a hand down */
export const hold = (p: Three, d: Three, e: Three, el: Three, more: Partial<Hand> = {}): Hand => ({ p, d, e, el, ...more });
export const free = (p: Three, el: Three, twist = 0, bend = 12, seen: Hand['seen'] = 'body'): Hand => ({ p, d: [0, 0, 1], e: [0, 1, 0], el, free: { twist, bend }, seen });

const NECK = 90 * Math.PI / 180, TILT = 22, SPINE = [0.28, 0.34, 0.38] as const;
const joints = NAMES.length, isEase = (x: unknown): x is Ease => typeof x === 'string';
/** The angle a key has at its end, or this one */
const easeOf = (key: readonly unknown[], other: Ease): Ease => { const last = key[key.length - 1]; return isEase(last) ? last : other; };
const direction = (v: Three): Vector3 => at(...v);
const limit = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));
const list = (q: Quaternion): number[] => [q.x, q.y, q.z, q.w];

/** The rotation that takes `from` to `to` and the hint `side` to `toSide` */
function aim(from: Vector3, to: Vector3, side: Vector3, toSide: Vector3): Quaternion {
  return new Quaternion().setFromRotationMatrix(frame(to, toSide).multiply(frame(from, side).transpose()));
}
/** The joint in the middle of an arm or a leg from a to b, bent towards `pole`. b comes nearer if it is too far away. */
function twoBones(a: Vector3, b: Vector3, first: number, second: number, pole: Vector3): { middle: Vector3; end: Vector3 } {
  const way = b.clone().sub(a), most = (first + second) * 0.9985, far = limit(way.length(), Math.abs(first - second) + 0.02, most);
  way.normalize();
  const c = limit((first * first + far * far - second * second) / (2 * first * far), -1, 1), side = pole.clone().addScaledVector(way, -pole.dot(way)).normalize();
  return { middle: a.clone().addScaledVector(way, first * c).addScaledVector(side, first * Math.sqrt(1 - c * c)), end: a.clone().addScaledVector(way, far) };
}

/** Rotations in the world against the rest, by joint, and where the joints are then */
type Turns = (Quaternion | undefined)[];
function placesOf(hip: Vector3, turns: Turns): { places: Vector3[]; all: Quaternion[] } {
  const places: Vector3[] = [], all: Quaternion[] = [];
  for (let i = 0; i < joints; i++) {
    const parent = PARENTS[i]!;
    all.push(turns[i] ?? all[parent] ?? new Quaternion());
    places.push(parent < 0 ? hip.clone() : OFFSETS[i]!.clone().applyQuaternion(all[parent]!).add(places[parent]!));
  }
  return { places, all };
}

/** Which way an arm points and to which side of that its elbow is */
interface Elbow { way: Vector3; side: Vector3 }
/** The arm in the picture before. It goes on from there: the lower arm never flips over, the elbow does not jump, and a round handle stays in the hand. */
export interface Before { twist?: number; elbow?: Elbow; bent?: Elbow; around?: Vector3 }
/** So far the elbow goes around the arm between two pictures at most */
const ELBOW = 16 * Math.PI / 180;
/** Where the elbow goes: towards the pole, but not all at once */
function elbowFor(way: Vector3, pole: Vector3, last: Elbow | undefined): Vector3 {
  const y = way.clone().normalize(), wanted = pole.clone().addScaledVector(y, -pole.dot(y)).normalize();
  if (!last) return wanted;
  const from = last.side.clone().applyQuaternion(new Quaternion().setFromUnitVectors(last.way, y)), turn = Math.atan2(from.clone().cross(wanted).dot(y), from.dot(wanted));
  return from.applyAxisAngle(y, limit(turn, -ELBOW, ELBOW));
}
/** twist: how far the hand is turned against the elbow, by the lower arm */
interface ArmTurns { turns: [Quaternion, Quaternion, Quaternion, Quaternion]; raw: Quaternion; twist: number }
const out = (side: HandSide): number => (side ? 1 : -1);
/** The arm for a hand joint at `hand` with this rotation. base: the root of the collar bone, chest: how the chest is turned. */
function armTo(side: HandSide, base: Vector3, chest: Quaternion, hand: Vector3, turn: Quaternion, pole: Vector3, before: Before = {}): ArmTurns {
  const s = out(side), [u, l, h] = [ARM[side] + 1, ARM[side] + 2, ARM[side] + 3] as const;
  const wanted = hand.clone().sub(base).applyQuaternion(chest.clone().invert()).normalize(), shoulder = OFFSETS[u]!.clone().applyQuaternion(chest).add(base);
  // The shoulder goes part of the way: up when the arm is up, forward when it reaches across
  const far = Math.min(1, hand.distanceTo(shoulder) / 0.45), up = limit(wanted.y * 0.62, -0.12, 0.62) * far, fore = limit((-wanted.z - 0.1) * 0.62, -0.45, 0.6) * far;
  const collar = chest.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), s * up)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), s * fore));
  shoulder.copy(OFFSETS[u]!).applyQuaternion(collar).add(base);
  const way = hand.clone().sub(shoulder).normalize(), elbow = elbowFor(way, pole, before.elbow);
  const { middle, end } = twoBones(shoulder, hand, OFFSETS[l]!.length(), OFFSETS[h]!.length(), elbow);
  const upper = middle.clone().sub(shoulder).normalize(), lower = end.clone().sub(middle).normalize(), hinge = upper.clone().cross(lower);
  if (hinge.length() < 1e-4) hinge.copy(pole).cross(upper);
  hinge.normalize();
  const rest = new Vector3(0, s, 0), along = OFFSETS[h]!.clone().normalize();
  const upperTurn = aim(OFFSETS[l]!.clone().normalize(), upper, rest, hinge), raw = aim(along, lower, rest, hinge);
  // More than half of the turn of the hand happens in the lower arm
  const against = raw.clone().invert().multiply(turn);
  let twist = 2 * Math.atan2(along.x * against.x + along.y * against.y + along.z * against.z, against.w);
  twist = ((((twist + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  if (before.twist !== undefined) twist += Math.round((before.twist - twist) / (2 * Math.PI)) * 2 * Math.PI;
  before.twist = twist;
  before.bent = { way, side: elbow };
  const lowerTurn = raw.clone().multiply(new Quaternion().setFromAxisAngle(along, twist * 0.55));
  return { turns: [collar, upperTurn, lowerTurn, turn], raw, twist };
}
/** Rotation and place of the hand joint that holds a handle there */
function handFor(side: HandSide, grip: Matrix4, tilt: number): { turn: Quaternion; place: Vector3 } {
  const rest = gripAt(side, tilt), turn = new Quaternion().setFromRotationMatrix(grip.clone().multiply(new Matrix4().extractRotation(rest).transpose()));
  const lever = RESTS[ARM[side] + 3]!.clone().sub(new Vector3().setFromMatrixPosition(rest));
  return { turn, place: lever.applyQuaternion(turn).add(new Vector3().setFromMatrixPosition(grip)) };
}

/** The four rotations of an arm at a key, each against its parent */
function armOf(side: HandSide, hand: Hand, base: Vector3, chest: Quaternion, hip: Quaternion, tilt: number, before?: Before): Quaternion[] {
  const space = { body: new Quaternion(), chest, hip }[hand.seen ?? 'body'], pole = direction(hand.el).applyQuaternion(space);
  const grip = frame(direction(hand.d).applyQuaternion(space), direction(hand.e).applyQuaternion(space)), p = direction(hand.p);
  if (hand.seen && hand.seen !== 'body') p.applyQuaternion(space).add(base);
  if (hand.round) return secondHand(side, grip.setPosition(p), 0, base, chest, pole, tilt, before);
  let { turn, place } = handFor(side, grip.setPosition(p), tilt), arm = armTo(side, base, chest, place, turn, pole, before);
  const along = new Vector3(out(side), 0, 0);
  if (hand.free) {
    const s = out(side), twist = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -s * hand.free.twist * Math.PI / 180), bend = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -s * hand.free.bend * Math.PI / 180);
    for (let i = 0; i < 3; i++) arm = armTo(side, base, chest, place, arm.raw.clone().multiply(twist).multiply(bend), pole);
    return against(arm.turns, chest);
  }
  // The handle stays where it is, the blade gives way
  const most = hand.bend ?? 50, lever = new Vector3().setFromMatrixPosition(gripAt(side, tilt)).sub(RESTS[ARM[side] + 3]!);
  for (let i = 0; i < 6; i++) {
    const lower = along.clone().applyQuaternion(arm.turns[2]), palm = along.clone().applyQuaternion(turn), bent = lower.angleTo(palm) * 180 / Math.PI;
    if (bent <= most + 0.5) break;
    const back = new Quaternion().setFromAxisAngle(palm.cross(lower).normalize(), (bent - most) * Math.PI / 180), held = lever.clone().applyQuaternion(turn).add(place);
    turn = back.multiply(turn);
    place = held.sub(lever.clone().applyQuaternion(turn));
    arm = armTo(side, base, chest, place, turn, pole, before);
  }
  return against(arm.turns, chest);
}
/** The left arm once more, for a weapon that is somewhere else now: held is the grip of the right hand */
export const regrip = (held: Matrix4, below: number, base: Vector3, chest: Quaternion, pole: Vector3, before: Before): Quaternion[] => secondHand(0, held, below, base, chest, pole, TILT, before);
/** So far a lower arm turns the hand without the help of the wrist. How much of the way around a handle the wrist takes over at most. */
const PALM = 80 * Math.PI / 180, HELPS = 55 * Math.PI / 180;
/** On a round handle the second hand turns as the arm wants it */
function secondHand(side: HandSide, grip: Matrix4, below: number, base: Vector3, chest: Quaternion, pole: Vector3, tilt: number, before?: Before): Quaternion[] {
  const x = new Vector3(), y = new Vector3(), z = new Vector3(), p = new Vector3(0, -below, 0).applyMatrix4(grip);
  grip.extractBasis(x, y, z);
  if (before?.around) x.copy(before.around).addScaledVector(y, -before.around.dot(y)).normalize();
  let arm: ArmTurns | null = null;
  for (let i = 0; i < 4; i++) {
    const { turn, place } = handFor(side, frame(y, x).setPosition(p), tilt);
    arm = armTo(side, base, chest, place, turn, pole, before);
    const lower = new Vector3(out(side), 0, 0).applyQuaternion(arm.raw);
    // An arm along the handle says nothing about the way around it: then it stays as it is
    lower.addScaledVector(y, -lower.dot(y));
    x.multiplyScalar(0.35).addScaledVector(lower, 0.65 / Math.max(0.5, lower.length())).normalize();
  }
  if (before) before.around = x.clone();
  // An arm along the handle would turn on and on with it: no further than a lower arm goes, the wrist does the rest
  for (let i = 0, left = HELPS; i < 2; i++) {
    const turned = Math.atan2(Math.sin(arm!.twist), Math.cos(arm!.twist)), much = turned - limit(turned, -PALM, PALM), along = new Vector3(out(side), 0, 0).applyQuaternion(arm!.raw).dot(y);
    if (!much || Math.abs(along) < 0.3 || left < 0.01) break;
    const helps = limit(-much / along, -left, left), { turn, place } = handFor(side, frame(y, x.applyAxisAngle(y, helps)).setPosition(p), tilt);
    left -= Math.abs(helps);
    arm = armTo(side, base, chest, place, turn, pole, before);
  }
  return against(arm!.turns, chest);
}
function against(turns: readonly Quaternion[], first: Quaternion): Quaternion[] {
  return turns.map((q, i) => (i ? turns[i - 1]! : first).clone().invert().multiply(q));
}

interface Stand { ball: Vector3; yaw: number; heel: number; low: boolean }
/** Where a foot is */
function footOf({ steps, lift = 0.07, yaw, heel = [[0, 0]], up = [[0, 0]] }: Steps): (t: number) => Stand {
  const yaws = numbers(yaw), heels = numbers(heel), ups = numbers(up);
  const on = (t: number, stand: Stand): Stand => { stand.ball.y += ups.at(t)[0]!; return stand; };
  return (t) => {
    const last = steps.length - 1, turn = { yaw: yaws.at(t)[0]!, heel: heels.at(t)[0]! };
    let i = steps.findIndex(([, to]) => t <= to);
    if (i < 0) i = last;
    const [from, , place] = steps[i]!;
    if (t >= from || i === 0) return on(t, { ball: at(place[0], place[1], 0), ...turn, low: true });
    const [, left, start] = steps[i - 1]!, x = (t - left) / (from - left), e = x * x * (3 - 2 * x), high = typeof lift === 'number' ? lift : lift[i - 1]!;
    return on(t, { ball: at(start[0] + (place[0] - start[0]) * e, start[1] + (place[1] - start[1]) * e, high * Math.sin(Math.PI * x ** 0.85) ** 1.3), ...turn, low: false });
  };
}
const numbers = (keys: readonly (readonly [number, number])[]): Track => new Track(keys.map((k) => k[0]), keys.map((k) => [k[1]]), keys.map(() => 'calm'));
const threes = (keys: readonly Key<[Three]>[]): Track => new Track(keys.map((k) => k[0]), keys.map((k) => k[1] as Three), keys.map((k) => easeOf(k, 'calm')));

/** What of the body lies on the sand: trunk, head and shoulders */
const LIES = BODY.filter(({ name }) => !/thigh|shin|foot|toes|lower|hand/.test(name)), lies = new Vector3();
/** So often the arms take the middle of a picture and its two neighbours. The limits of wrist and elbow begin and end from one picture to the next, and the weapon would tremble in the blow. */
const CALMER = 2;
/** And so often after the blow: the way back is several times as quick as it is written */
const AFTERWARDS = 10;
function calm(poses: readonly Pose[], from: number, first = 1): void {
  const was = poses.map((p) => p.slice(from, from + 16));
  for (let i = first; i < poses.length - 1; i++) for (let j = 0; j < 16; j += 4) {
    const [a, b, c] = [was[i - 1]!, was[i]!, was[i + 1]!], dot = (o: Float32Array): number => (o[j]! * b[j]! + o[j + 1]! * b[j + 1]! + o[j + 2]! * b[j + 2]! + o[j + 3]! * b[j + 3]! < 0 ? -1 : 1), sa = dot(a), sc = dot(c);
    const q = [0, 1, 2, 3].map((k) => sa * a[j + k]! + 2 * b[j + k]! + sc * c[j + k]!), long = Math.hypot(...q);
    q.forEach((v, k) => { poses[i]![from + j + k] = v / long; });
  }
}
/** Works a movement out, so many pictures for each second */
export function solve(move: Move, rate = 60): Clip {
  const tilt = move.tilt ?? TILT, T = move.length, { hip } = move;
  const place = new Track(hip.map((k) => k[0]), hip.map((k) => k[1] as Three), hip.map((k) => easeOf(k, 'calm')));
  const hipTurn = new Track(hip.map((k) => k[0]), hip.map((k) => k[2] as Three), hip.map((k) => easeOf(k, 'pass')));
  const chest = threes(move.chest), head = new Track(move.head.map((k) => k[0]), move.head.map((k) => k[1]), move.head.map(() => 'calm')), gaze = numbers(move.gaze ?? [[0, 1]]);
  const feet = move.feet.map(footOf), sand = move.sand && numbers(move.sand);

  const torso = (t: number): { p: Vector3; turns: Turns } => {
    const [r, f, u] = place.at(t) as unknown as Three, turns: Turns = [turned(...(hipTurn.at(t) as unknown as Three))], c = chest.at(t);
    SPINE.forEach((w, i) => turns.push(turns[i]!.clone().multiply(turned(c[0]! * w, c[1]! * w, c[2]! * w))));
    return { p: at(r, f, u), turns };
  };
  const armTracks = (side: HandSide, keys: readonly Key<[Hand]>[]): Track[] => {
    const solved = keys.map((k) => {
      const { p, turns } = torso(k[0]), { places } = placesOf(p, turns);
      return armOf(side, k[1] as Hand, places[ARM[side]]!, turns[CHEST]!, turns[PELVIS]!, side ? tilt : move.tiltLeft ?? tilt);
    });
    return [0, 1, 2, 3].map((i) => new Track(keys.map((k) => k[0]), solved.map((q) => list(q[i]!)), keys.map((k) => easeOf(k, 'pass')), true));
  };
  const arms = [move.left ? armTracks(0, move.left) : null, armTracks(1, move.right)] as const;
  const elbow = move.second && threes(move.second.elbow), grip = gripAt(1, tilt), air = move.air?.map((a) => ({
    much: numbers(a.much), places: new Track(a.places.map((k) => k[0]), a.places.map((k) => k.slice(1)), a.places.map(() => 'calm')),
  }));

  /** Between two keys: place and directions on their own, the arm after that */
  const between = move.exact ? (['p', 'd', 'e', 'el'] as const).map((part) => new Track(move.right.map((k) => k[0]), move.right.map((k) => (k[1] as Hand)[part]), move.right.map((k) => easeOf(k, 'pass')))) : null, bends = move.exact ? numbers(move.right.map((k) => [k[0], (k[1] as Hand).bend ?? 50])) : null;
  const before: Before = {}, other: Before = {};
  const handAt = (t: number): Hand => {
    const [p, d, e, el] = between!.map((track) => track.at(t) as unknown as Three);
    return { ...(move.right[0]![1] as Hand), bend: bends!.at(t)[0]!, p: p!, d: d!, e: e!, el: el! };
  };
  const poseAt = (t: number): Pose => {
    const { p, turns } = torso(t), body = turns[CHEST]!, [yaw, pitch] = head.at(t) as [number, number], locals: Quaternion[] = [];
    const look = body.clone().multiply(turned(yaw, pitch)).slerp(turned(yaw, pitch), gaze.at(t)[0]!);
    // Nobody looks over their own back: the neck goes so far, then the eyes have to do
    const far = body.angleTo(look);
    if (far > NECK) look.copy(body.clone().slerp(look, NECK / far));
    turns[4] = body.clone().slerp(look, 0.45);
    turns[HEAD] = look;
    for (const side of [1, 0] as const) {
      const tracks = arms[side];
      if (side && between) {
        before.elbow = before.bent;
        armOf(1, handAt(t), placesOf(p, turns).places[ARM[1]]!, body, turns[PELVIS]!, tilt, before).forEach((q, i) => { turns[ARM[1] + i] = (i ? turns[ARM[1] + i - 1]! : body).clone().multiply(q); });
        continue;
      }
      if (tracks) { tracks.forEach((track, i) => { turns[ARM[side] + i] = (i ? turns[ARM[side] + i - 1]! : body).clone().multiply(new Quaternion(...(track.at(t) as [number, number, number, number]))); }); continue; }
      const { places, all } = placesOf(p, turns), hand = ARM[1] + 3;
      const held = new Matrix4().compose(places[hand]!, all[hand]!, new Vector3(1, 1, 1)).multiply(new Matrix4().makeTranslation(RESTS[hand]!.clone().negate())).multiply(grip);
      other.elbow = other.bent;
      const [cx, ...rest] = [body, ...secondHand(0, held, move.second!.below, places[ARM[0]]!, body, direction(elbow!.at(t) as unknown as Three), TILT, other)];
      rest.forEach((q, i) => { turns[ARM[0] + i] = (i ? turns[ARM[0] + i - 1]! : cx!).clone().multiply(q); });
    }
    const flat = sand?.at(t)[0] ?? 0;
    if (flat > 0) {
      const { places, all } = placesOf(p, turns);
      let lowest = Infinity;
      for (const { joint, from, to, r } of LIES) for (const end of [from, to]) lowest = Math.min(lowest, lies.copy(end).applyQuaternion(all[joint]!).add(places[joint]!).y - r - 0.02);
      p.y -= lowest * flat;
    }
    const pose = newPose();
    pose.set([p.x, p.y, p.z]);
    turns.forEach((q, i) => { if (q && i < LEG[0]) locals[i] = i ? turns[PARENTS[i]!]!.clone().invert().multiply(q) : q; });
    locals.forEach((q, i) => pose.set(list(q), turnOf(i)));
    for (const side of [0, 1] as const) {
      const s = out(side), { ball, yaw: way, heel, low } = feet[side]!(t), leg = LEG[side], foot = turned(way, heel), hipJoint = OFFSETS[leg]!.clone().applyQuaternion(turns[0]!).add(p);
      const ankle = RESTS[leg + 2]!.clone().sub(RESTS[leg + 3]!).applyQuaternion(foot).add(ball);
      ankle.y += 0.015;
      const pole = at(0, 1.1, 0).applyQuaternion(turned(way)).add(at(s * 0.154, 0.7, 0).applyQuaternion(turns[0]!));
      let toes = low ? -heel : -0.3 * heel;
      const up = air?.[side], much = up?.much.at(t)[0] ?? 0;
      if (up && much > 0) {
        const [r, f, u, tilted] = up.places.at(t) as [number, number, number, number];
        ankle.lerp(at(r, f, u).applyQuaternion(turns[0]!).add(hipJoint), much);
        foot.slerp(turns[0]!.clone().multiply(turned(0, tilted)), much);
        pole.lerp(at(s * 0.25, 1, 0.35).applyQuaternion(turns[0]!), much);
        toes *= 1 - much;
      }
      pose.set([ankle.x, ankle.y, ankle.z, ...list(foot), toes * Math.PI / 180, pole.x, pole.y, pole.z], FEET + side * FOOT);
    }
    return pose;
  };
  const count = Math.max(2, Math.round(T * rate) + 1);
  const poses = Array.from({ length: count }, (_, i) => poseAt((i / (count - 1)) * T));
  // The second hand holds on to what the first one holds: smoothed each on its own they would let go of it
  if (between && !move.second && move.marks[0] > 0) {
    for (let again = 0; again < CALMER; again++) calm(poses, turnOf(ARM[1]));
    // Each time from one picture later on, so that there is no edge
    for (let again = 0; again < AFTERWARDS; again++) calm(poses, turnOf(ARM[1]), Math.ceil(move.marks[1] * rate) + 1 + (AFTERWARDS - again) % 4);
  }
  return { length: T, rate: (count - 1) / T, poses, marks: move.marks, both: !!move.second, below: move.second?.below ?? 0 };
}
