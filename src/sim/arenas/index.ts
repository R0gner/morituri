/** All arenas. One file each, and one line here. */
import { SHAPE, SMALL_PEOPLE } from '../numbers';
import type { Arena, ArenaPlan } from '../types';
import { columns } from './columns';
import { cross } from './cross';
import { gates } from './gates';
import { passage } from './passage';
import { pit } from './pit';
import { sands } from './sands';

export const ARENAS: readonly ArenaPlan[] = [sands, gates, columns, passage, pit, cross];

/** Whether an arena may have this shape: how much wider than high it is */
export const isShape = (shape: unknown): shape is number => typeof shape === 'number' && shape >= SHAPE.least && shape <= SHAPE.most;
/** The shape for a screen: its own, or the nearest there is. A screen that is 16:9 but for a pixel is 16:9. */
export function shapeOf(width: number, height: number): number {
  const shape = width / height;
  if (!(shape > 0) || Math.abs(shape / SHAPE.usual - 1) < SHAPE.hair) return SHAPE.usual;
  return Math.min(SHAPE.most, Math.max(SHAPE.least, shape));
}

/** Those in another shape than 16:9. The same one is always the same object: whoever has worked something out for it finds it again. */
const made = new Map<string, Arena>(), KEPT = 24;
/** In the size for so many people */
export function arenaOf(id: string, people: number, shape: number = SHAPE.usual): Arena {
  const plan = ARENAS.find((a) => a.id === id);
  if (!plan) throw new Error(`There is no arena ${id}`);
  if (!isShape(shape)) throw new Error(`There is no arena of the shape ${shape}`);
  const size = people <= SMALL_PEOPLE ? 'small' : 'large';
  if (shape === SHAPE.usual) return plan[size];
  const key = `${id} ${size} ${shape}`, arena = made.get(key) ?? plan.make(size, shape);
  // The one that was asked for last is the last to go
  made.delete(key);
  made.set(key, arena);
  if (made.size > KEPT) made.delete(made.keys().next().value!);
  return arena;
}
