/** What flies, falls and lies around. */
import { covers, faces, hurt, perfect, tear, type After } from './blows';
import { CAN, enter, guardOf, HANDS, push } from './fighter';
import { empty, hold } from './hands';
import { atan2, cos, hypot, sin } from './math';
import { BACK, CATCH, CATCH_ARC, FALL, FLIGHT, PUSH, RADIUS, STEP } from './numbers';
import { firstWall, meets, outOfWalls, place, sees, turnTo, wrapDelta, type Touch } from './space';
import type { Fighter, HandSide, Thing, WeaponKind, World } from './types';
import { WEAPONS, type Effect } from './weapons';

/** In the air, at the height of the chest, still without speed */
export function newThing(world: World, kind: WeaponKind, { x, y }: { x: number; y: number }, angle: number): Thing {
  const t: Thing = { id: world.nextThing++, kind, mode: 'air', x, y, vx: 0, vy: 0, height: FLIGHT.height, angle, spin: 0, owner: -1, crossed: 0, falls: 0, into: -1, passed: [] };
  world.things.push(t);
  return t;
}
/** On the ground at once, where one can get at it */
export function layDown(world: World, t: Thing): void {
  t.mode = 'ground';
  t.vx = t.vy = t.spin = t.height = t.falls = 0;
  outOfWalls(world.arena, t, FLIGHT.radius);
}

export function throwIt(world: World, f: Fighter): void {
  const kind = empty(f, f.hand);
  if (!kind) return;
  const { speed, spin } = WEAPONS[kind].throw, t = newThing(world, kind, f, f.angle);
  t.vx = cos(f.angle) * speed;
  t.vy = sin(f.angle) * speed;
  t.spin = spin;
  t.owner = f.id;
  world.events.push({ type: 'throw', who: f.id, thing: t.id, kind, x: f.x, y: f.y });
}

export function moveThings(world: World, after: After): void {
  for (const t of world.things.slice()) {
    if (t.mode !== 'air') continue;
    if (t.falls > 0) fall(world, t);
    else fly(world, t, after);
  }
}

/** Whether it can meet somebody at all: not who lies, who threw it, or whom it has passed. Whoever is low now it passes in this step. */
const mayMeet = (t: Thing, f: Fighter): boolean => CAN[f.state].aloft && (f.id !== t.owner || t.crossed > 0) && !t.passed.includes(f.id);

function fly(world: World, t: Thing, after: After): void {
  if (world.phase === 'fight') steer(world, t);
  const dx = t.vx * STEP, dy = t.vy * STEP, wall = firstWall(world.arena, t.x, t.y, dx, dy, FLIGHT.radius);
  t.angle = WEAPONS[t.kind].throw.way === 'point' ? atan2(t.vy, t.vx) : turnTo(0, t.angle + t.spin * STEP);
  const met = world.phase === 'fight' ? firstMet(world, t, dx, dy, wall ? wall.t : 1) : null;
  if (met) {
    place(world.arena, t, t.x + dx * met.at, t.y + dy * met.at);
    if (met.struck) knockAway(world, t, met.who);
    else arrive(world, t, met.who, after);
    return;
  }
  if (wall) { hitWall(world, t, dx, dy, wall); return; }
  const x = t.x + dx, y = t.y + dy, { width, height } = world.arena;
  place(world.arena, t, x, y);
  if (x < 0 || y < 0 || x >= width || y >= height) crossEdge(world, t);
}

/** Towards the nearest one in front, a little */
function steer(world: World, t: Thing): void {
  const way = atan2(t.vy, t.vx);
  let turn = 0, least = FLIGHT.steerFar;
  for (const f of world.fighters) {
    if (!mayMeet(t, f)) continue;
    const [dx, dy] = wrapDelta(world, f.x - t.x, f.y - t.y), far = hypot(dx, dy), to = turnTo(way, atan2(dy, dx));
    if (far >= least || Math.abs(to) > FLIGHT.steerAngle || !sees(world.arena, t, f)) continue;
    least = far;
    turn = to;
  }
  if (!turn) return;
  const most = FLIGHT.steerSpeed * STEP, angle = way + Math.max(-most, Math.min(most, turn)), speed = hypot(t.vx, t.vy);
  t.vx = cos(angle) * speed;
  t.vy = sin(angle) * speed;
}

interface Met { who: Fighter; at: number; struck: boolean }
/** Whom it meets first on its way in this step, the whole way and not only its end: a strike that hits it away, or a body */
function firstMet(world: World, t: Thing, dx: number, dy: number, until: number): Met | null {
  let first: Met | null = null;
  for (const f of world.fighters) {
    if (!mayMeet(t, f)) continue;
    const [x, y] = wrapDelta(world, t.x - f.x, t.y - f.y), at = meets(x, y, dx, dy, RADIUS + FLIGHT.radius);
    if (at !== null && at <= until && f.low) { t.passed.push(f.id); continue; }
    const struck = struckAt(f, x, y, dx, dy), when = struck ?? at;
    if (when === null || when > until || (first && when >= first.at)) continue;
    first = { who: f, at: when, struck: struck !== null };
  }
  return first;
}
/** When it comes into a strike in its active time. Bare fists do not stop anything. */
function struckAt(f: Fighter, x: number, y: number, dx: number, dy: number): number | null {
  const kind = f.holds[f.hand];
  if (f.state !== 'strike' || f.phase !== 'active' || !kind) return null;
  const { reach, arc } = WEAPONS[kind].strike, at = meets(x, y, dx, dy, reach);
  if (at === null) return null;
  if (faces(f, x + dx * at, y + dy * at, arc, FLIGHT.radius)) return at;
  return faces(f, x + dx, y + dy, arc, FLIGHT.radius) ? 1 : null;
}
function knockAway(world: World, t: Thing, by: Fighter): void {
  world.events.push({ type: 'deflect', who: by.id, thing: t.id, x: t.x, y: t.y });
  comeDown(t, cos(by.angle) * FALL.struck, sin(by.angle) * FALL.struck);
}

/** It has reached a body: caught, stopped by a shield, or a hit */
function arrive(world: World, t: Thing, f: Fighter, after: After): void {
  if (caught(world, t, f)) return;
  const angle = atan2(t.vy, t.vx), by = t.owner, { kind } = t;
  // Nothing but a shield stops what flies
  if (covers(f, -t.vx, -t.vy) && guardOf(f)!.by === 'shield') {
    const inTime = perfect(f), { tearsShield, breaksBlock } = WEAPONS[kind];
    world.events.push({ type: 'block', who: f.id, by, kind, perfect: inTime, broken: false, x: f.x, y: f.y });
    if (inTime) { sendBack(t, f); return; }
    comeDown(t, -t.vx * FALL.body, -t.vy * FALL.body);
    after.push(() => {
      if (tearsShield || breaksBlock) { tear(world, f, angle); return; }
      if (f.state === 'raise') push(f, angle, PUSH.block);
    });
    return;
  }
  const effect = effectNow(world, t, f);
  comeDown(t, t.vx * FALL.body, t.vy * FALL.body);
  after.push(() => {
    const lived = f.state !== 'dead';
    hurt(world, f, { by, kind, effect, angle, thrown: true });
    if (!lived || f.state !== 'dead') return;
    // It stays in them, so it does not turn any more
    t.into = f.id;
    t.spin = 0;
  });
}
/** What turns kills with the half in which the blade is */
function effectNow(world: World, t: Thing, f: Fighter): Effect {
  const { way, effect } = WEAPONS[t.kind].throw;
  if (way !== 'turning') return effect;
  const [dx, dy] = wrapDelta(world, f.x - t.x, f.y - t.y);
  return Math.abs(turnTo(t.angle, atan2(dy, dx))) < Math.PI / 2 ? effect : 'down';
}
function sendBack(t: Thing, by: Fighter): void {
  const speed = hypot(t.vx, t.vy), faster = -Math.min(BACK, FLIGHT.fastest / speed);
  t.vx *= faster;
  t.vy *= faster;
  t.owner = by.id;
  t.crossed = 0;
  t.passed = [];
}
function caught(world: World, t: Thing, f: Fighter): boolean {
  const ready = f.state === 'free' || (f.state === 'strike' && !f.holds[f.hand] && f.phase !== 'recover');
  if (!ready || !faces(f, -t.vx, -t.vy, CATCH_ARC)) return false;
  const free = (hand: HandSide): boolean => !f.holds[hand] && f.fresh[hand] && f.held[hand] <= CATCH;
  const hand = HANDS.find(free);
  if (hand === undefined || (WEAPONS[t.kind].hands === 2 && (f.holds[0] || f.holds[1]))) return false;
  if (f.state === 'strike') enter(f, 'free');
  hold(f, hand, t.kind);
  f.early.hand0 = f.early.hand1 = 0;                // the press was for this
  world.things.splice(world.things.indexOf(t), 1);
  world.events.push({ type: 'catch', who: f.id, thing: t.id, x: t.x, y: t.y });
  return true;
}

function hitWall(world: World, t: Thing, dx: number, dy: number, wall: Touch): void {
  const sticks = WEAPONS[t.kind].throw.way === 'point';
  bounce(world, t, dx, dy, wall);
  world.events.push({ type: 'wall', thing: t.id, kind: t.kind, sticks, x: t.x, y: t.y });
  if (!sticks) { comeDown(t, t.vx, t.vy); return; }
  t.mode = 'stuck';
  t.vx = t.vy = t.spin = 0;
}
function crossEdge(world: World, t: Thing): void {
  world.events.push({ type: 'edge', thing: t.id, x: t.x, y: t.y });
  t.crossed++;
  t.passed = [];
  const speed = hypot(t.vx, t.vy), faster = Math.min(FLIGHT.faster, FLIGHT.fastest / speed);
  t.vx *= faster;
  t.vy *= faster;
  if (t.crossed < FLIGHT.edges) return;
  const slow = FLIGHT.comesDown / FALL.time / (speed * faster);
  comeDown(t, t.vx * slow, t.vy * slow);
}

/** From now on it only falls, and hurts nobody */
function comeDown(t: Thing, vx: number, vy: number): void {
  t.vx = vx;
  t.vy = vy;
  t.falls = FALL.time;
}
function fall(world: World, t: Thing): void {
  const dx = t.vx * STEP, dy = t.vy * STEP, wall = firstWall(world.arena, t.x, t.y, dx, dy, FLIGHT.radius);
  if (wall) bounce(world, t, dx, dy, wall);
  else place(world.arena, t, t.x + dx, t.y + dy);
  t.angle = turnTo(0, t.angle + t.spin * STEP);
  t.falls -= STEP;
  const left = Math.max(0, t.falls / FALL.time);
  t.height = FLIGHT.height * (1 - (1 - left) * (1 - left));
  if (t.falls > 0) return;
  layDown(world, t);
  world.events.push({ type: 'land', thing: t.id, kind: t.kind, x: t.x, y: t.y });
}
function bounce(world: World, t: Thing, dx: number, dy: number, { t: when, nx, ny }: Touch): void {
  place(world.arena, t, t.x + dx * when + nx * 0.001, t.y + dy * when + ny * 0.001);
  const into = t.vx * nx + t.vy * ny;
  t.vx = (t.vx - 2 * into * nx) * FALL.wall;
  t.vy = (t.vy - 2 * into * ny) * FALL.wall;
}
