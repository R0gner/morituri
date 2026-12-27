/** All arenas. One file each, and one line here. */
import { SMALL_PEOPLE } from '../numbers';
import type { Arena, ArenaPlan } from '../types';
import { columns } from './columns';
import { cross } from './cross';
import { gates } from './gates';
import { passage } from './passage';
import { pit } from './pit';
import { sands } from './sands';

export const ARENAS: readonly ArenaPlan[] = [sands, gates, columns, passage, pit, cross];

/** In the size for so many people */
export function arenaOf(id: string, people: number): Arena {
  const plan = ARENAS.find((a) => a.id === id);
  if (!plan) throw new Error(`There is no arena ${id}`);
  return people <= SMALL_PEOPLE ? plan.small : plan.large;
}
