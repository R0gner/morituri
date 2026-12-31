/** A stage as a copy, as a text for the network, and as a short sum of it. The arena is known everywhere and does not travel, only its shape if it is another one than 16:9. */
import { arenaOf, type Arena } from '../sim';
import type { Stage } from './stage';

/** Plain data only. What never changes is shared: the arena, and the events of the last step. */
const SHARED = new Set(['arena', 'events', 'options']);
function copy<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) return value.map(copy) as T;
  const out: Record<string, unknown> = {};
  for (const key in value) out[key] = SHARED.has(key) ? value[key] : copy(value[key]);
  return out as T;
}
export const copyStage = (stage: Stage): Stage => copy(stage);

/** JSON forgets that a zero was below zero, but an arc tangent does not: this stands for it. Texts that begin like it get another one in front. */
const BELOW = '\u0001';
export const write = (stage: Stage): string => JSON.stringify(stage, (key, v: unknown) => {
  if (key === 'events') return [];
  if (key === 'arena' && typeof v === 'object') return (v as Arena | null)?.shape ?? null;
  if (typeof v === 'string' && v.startsWith(BELOW)) return BELOW + v;
  return Object.is(v, -0) ? BELOW : v;
});
const back = (v: unknown): unknown => (typeof v !== 'string' || !v.startsWith(BELOW) ? v : v === BELOW ? -0 : v.slice(BELOW.length));
export function read(text: string): Stage {
  const stage = JSON.parse(text, (_, v: unknown) => back(v)) as Stage, { world } = stage;
  // In a shape that no arena has it throws
  if (world) world.arena = arenaOf(stage.arena, world.fighters.length, (world.arena as unknown as number | null) ?? undefined);
  return stage;
}

export function sumOf(stage: Stage): number {
  const text = write(stage);
  let sum = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193);
  return sum >>> 0;
}
