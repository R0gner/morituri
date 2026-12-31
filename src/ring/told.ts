/** What has just happened, in a few words for somebody who reads it later. Not for the screen: it is the same in every language. */
import type { GameEvent } from '../sim';
import { NAMES } from './stage';

/** Nothing anybody would talk about */
const DULL = new Set<GameEvent['type']>(['step', 'land', 'roundStart', 'twoLeft', 'box', 'stoneThrown', 'stoneLands']);
const FLAGS = ['thrown', 'kills', 'perfect', 'broken'] as const;

/** `hit player to round, sword, kills`. null: that is nothing to tell. */
export function eventText(event: GameEvent): string | null {
  if (DULL.has(event.type)) return null;
  const e = event as unknown as Record<string, unknown>, name = (i: unknown): string => (typeof i === 'number' ? NAMES[i] ?? '' : '');
  const people = [name(e['by'] ?? e['a']), name(e['who'] ?? e['b'])].filter(Boolean).join(' to ');
  return [`${event.type}${people && ` ${people}`}`, e['kind'], ...FLAGS.filter((f) => e[f] === true)].filter(Boolean).join(', ');
}
