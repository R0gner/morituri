/** Whoever has no person. For now they only wander about: thinking comes with issue #10. */
import { between, createRng, random } from './rng';
import type { Brain, Grade, Input, World } from './types';
import { emptyInput } from './world';

export const createBrain = (grade: Grade, seed: number): Brain => ({ grade, rng: createRng(seed) });

/** Once for every step. May change the brain, never the world. */
export function botInput(world: World, who: number, brain: Brain): Input {
  const last = world.fighters[who]!.before, input = emptyInput();
  if ((last.moveX || last.moveY) && random(brain.rng) > 0.02) return { ...input, moveX: last.moveX, moveY: last.moveY };
  const angle = between(brain.rng, 0, Math.PI * 2);
  return { ...input, moveX: Math.cos(angle), moveY: Math.sin(angle) };
}
