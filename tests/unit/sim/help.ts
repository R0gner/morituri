/** A fight set up by hand: who stands where with what, and what they press. */
import { createWorld, emptyInput, numbers, stepWorld, WEAPONS, type Arena, type Fighter, type GameEvent, type Input, type WeaponKind, type World } from '../../../src/sim';

export const FIELD: Arena = {
  id: 'field', width: 20, height: 10, walls: [], columns: [],
  places: Array.from({ length: 8 }, (_, i) => ({ x: 1 + i * 2, y: 1 })), boxes: [{ x: 10, y: 9 }, { x: 5, y: 9 }, { x: 15, y: 9 }],
};
export interface Setup { x: number; y?: number; angle?: number; left?: WeaponKind; right?: WeaponKind; both?: WeaponKind }

/** The fight has just begun. No boxes come, unless they are what is tested. */
export function fight(fighters: Setup[], arena: Partial<Arena> = {}): World {
  const world = createWorld({ arena: { ...FIELD, ...arena }, people: fighters.map((_, i) => `p${i}`), seed: 1 });
  fighters.forEach(({ x, y = 5, angle = 0, left, right, both }, i) => {
    Object.assign(world.fighters[i]!, { x, y, angle, holds: [both ?? left ?? null, both ?? right ?? null] });
  });
  world.time = numbers.RISE;
  const places = fighters.map(({ x, y = 5 }) => ({ x, y }));
  stepWorld(world, []);
  world.fighters.forEach((f, i) => Object.assign(f, places[i]));
  world.boxes = [];
  world.nextBox = Infinity;
  world.events = [];
  return world;
}

export type Press = Partial<Input>;
export const LEFT: Press = { hand: [true, false] }, RIGHT: Press = { hand: [false, true] };
export const THROW_LEFT: Press = { throw: [true, false] }, THROW_RIGHT: Press = { throw: [false, true] };
export const ROLL: Press = { roll: true }, JUMP: Press = { jump: true }, BLOCK: Press = { block: true };

/** Seconds until a strike with it is active, one step before, and until it is over */
export const before = (kind: WeaponKind): number => WEAPONS[kind].strike.windup - 1 / 60;
export const whole = (kind: WeaponKind): number => WEAPONS[kind].strike.windup + WEAPONS[kind].strike.active + WEAPONS[kind].strike.recover;

/** So many seconds with the same buttons. All events in it. */
export function go(world: World, seconds: number, ...presses: (Press | null)[]): GameEvent[] {
  const events: GameEvent[] = [], inputs = world.fighters.map((_, i) => ({ ...emptyInput(), ...presses[i] }));
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    stepWorld(world, inputs);
    events.push(...world.events);
  }
  return events;
}
/** Pressed for one step, then let go */
export const tap = (world: World, seconds: number, ...presses: (Press | null)[]): GameEvent[] =>
  [...go(world, 1 / 60, ...presses), ...go(world, seconds - 1 / 60)];

export const all = <T extends GameEvent['type']>(events: GameEvent[], type: T): Extract<GameEvent, { type: T }>[] =>
  events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
export const states = (world: World): string[] => world.fighters.map((f: Fighter) => f.state);

/** Something that lies there */
export function lay(world: World, kind: WeaponKind, x: number, y = 5): void {
  world.things.push({ id: world.nextThing++, kind, mode: 'ground', x, y, vx: 0, vy: 0, height: 0, angle: 0, spin: 0, owner: -1, crossed: 0, falls: 0, into: -1, passed: [] });
}
