/**
 * The gladiators. For each one in the round:
 *
 *   const figure = createFighter('#d8402f');
 *   scene.add(figure.object);                                   stays at 0,0,0
 *   figure.show(fighter, { x, z, turn, rise }, seconds, rest); for every picture. seconds: 0 while time stands still
 *   figure.hands[side]                                          where the thing in that hand is, in the arena (a heavy one: hands[1])
 *   figure.head, figure.crest                                   where a helmet sits, and what swings on it
 *
 * It takes the state of the rules and changes nothing. `ready` is false until the model has been loaded.
 */
import { Color } from 'three/webgpu';
import { Figure } from './figure';
import { loadShape } from './model';

export { meetingOf, threatOf } from './aim';
export type { Figure, Scene, Spot } from './figure';
export { BOOT, JOY, waysWith, type Way } from './moves/winning';
export type { Wins } from './whole';
export const createFighter = (color: string | Color, breath = 0): Figure => new Figure(new Color(color), breath);
/** Early, so that the model is there when the first round begins */
export const loadFighters = (): Promise<unknown> => loadShape();
