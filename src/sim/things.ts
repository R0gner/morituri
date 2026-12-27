/** What flies, falls and lies around. */
import { empty } from './hands';
import { FALL, FLIGHT, STEP } from './numbers';
import { firstWall, outOfWalls, place } from './space';
import type { Fighter, Thing, WeaponKind, World } from './types';
import { WEAPONS } from './weapons';

/** In the air, at the height of the chest, still without speed */
export function newThing(world: World, kind: WeaponKind, { x, y }: { x: number; y: number }, angle: number): Thing {
  const t: Thing = { id: world.nextThing++, kind, mode: 'air', x, y, vx: 0, vy: 0, height: FLIGHT.height, angle, spin: 0, owner: -1, crossed: 0, falls: 0, passed: [] };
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
  t.vx = Math.cos(f.angle) * speed;
  t.vy = Math.sin(f.angle) * speed;
  t.spin = spin;
  t.owner = f.id;
  t.falls = FALL.time;                              // for now it only falls, hitting comes next
  world.events.push({ type: 'throw', who: f.id, thing: t.id, kind, x: f.x, y: f.y });
}

export function moveThings(world: World): void {
  for (const t of world.things) if (t.mode === 'air') fall(world, t);
}

function fall(world: World, t: Thing): void {
  const dx = t.vx * STEP, dy = t.vy * STEP, wall = firstWall(world.arena, t.x, t.y, dx, dy, FLIGHT.radius);
  if (wall) bounce(world, t, dx, dy, wall);
  else place(world.arena, t, t.x + dx, t.y + dy);
  t.angle += t.spin * STEP;
  t.falls -= STEP;
  const left = Math.max(0, t.falls / FALL.time);
  t.height = FLIGHT.height * (1 - (1 - left) ** 2);
  if (t.falls > 0) return;
  layDown(world, t);
  world.events.push({ type: 'land', thing: t.id, kind: t.kind, x: t.x, y: t.y });
}
export function bounce(world: World, t: Thing, dx: number, dy: number, { t: when, nx, ny }: { t: number; nx: number; ny: number }): void {
  place(world.arena, t, t.x + dx * when + nx * 0.001, t.y + dy * when + ny * 0.001);
  const into = t.vx * nx + t.vy * ny;
  t.vx = (t.vx - 2 * into * nx) * FALL.wall;
  t.vy = (t.vy - 2 * into * ny) * FALL.wall;
}
