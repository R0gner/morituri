/** On the ground: jumping on, sitting on somebody, getting off. Comes next. */
import type { Fighter, World } from './types';

export function jumpOn(_world: World, _f: Fighter): boolean { return false; }
export function whileJumping(_world: World, _f: Fighter): void {}
export function onTop(_world: World, _f: Fighter): void {}
export function letGo(_world: World, _f: Fighter): void {}
