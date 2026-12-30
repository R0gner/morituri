/** The winner: which way, that nobody does the same twice in a row, where they go, and the camera that stays with them */
import { Color, Vector3 } from 'three/webgpu';
import { expect, test, vi } from 'vitest';
import { arenaOf, createMatch, createWorld, numbers, startRound, WEAPON_KINDS, WEAPONS, wonBy, type Frame, type WeaponKind, type World } from '../../../src/sim';
import { SCORE_TIME } from '../../../src/game';
import { Eye, RIDE } from '../../../src/view/camera';
import { Figure } from '../../../src/view/fighter/figure';
import { JOY, waysWith, winningOf } from '../../../src/view/fighter/moves/winning';
import { chosen, clear, Triumph, TRIUMPH } from '../../../src/view/triumph';

vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: () => new Promise(() => {}) }));

type Held = [WeaponKind | null, WeaponKind | null];
const HELD: Held[] = [null, ...WEAPON_KINDS].flatMap((a) => [null, ...WEAPON_KINDS].map((b): Held => [a, b])).filter(([a, b]) => (a && WEAPONS[a].hands === 2) || (b && WEAPONS[b].hands === 2) ? a === b : true);

test('the same for everybody, and never the same twice in a row, whatever is held', () => {
  for (const held of HELD) for (const reachable of [true, false]) {
    const ways = waysWith(held, reachable);
    expect(ways.length, `${held}`).toBeGreaterThan(1);
    expect(ways.includes('boot')).toBe(reachable);
    const all = new Set<string>();
    let last;
    for (let seed = 0; seed < 60; seed++) {
      const way = chosen(seed, 'a', ways, last);
      expect(way).toBe(chosen(seed, 'a', ways, last));
      expect(way).not.toBe(last);
      all.add(last = way);
    }
    expect(all.size, `${held}`).toBe(ways.length);
  }
});

// One test for each way: all of them together are a hundred thousand pictures
test.each(['sky', 'clang', 'boot', 'roar', 'joy'] as const)('%s: no hand and no foot goes into the sand, and nothing jumps from one picture to the next', (way) => {
  const all = HELD.filter((held) => way === 'joy' || waysWith(held, true).includes(way));
  expect(all.length).toBeGreaterThan(0);
  for (const held of all) {
    const world = createWorld({ arena: arenaOf('sands', 2), people: ['a'], seed: 1 }), f = world.fighters[0]!, figure = new Figure(new Color());
    Object.assign(f, { state: 'free', holds: held });
    const main = held[1] && WEAPONS[held[1]].hands === 2 ? held[1] : held[0], { move } = winningOf(way, main, held[1]);
    const joints = (): Vector3[] => (figure as unknown as { bones: { bones: { matrixWorld: import('three/webgpu').Matrix4 }[] } }).bones.bones.map((b) => new Vector3().setFromMatrixPosition(b.matrixWorld));
    let before: Vector3[] | null = null;
    for (let since = 0; since < (way === 'joy' ? JOY : move.length * 2); since += numbers.STEP) {
      figure.show(f, { x: 0, z: 0, turn: 0, rise: 0 }, numbers.STEP, 0, { wins: { way, since } });
      const now = joints();
      now.forEach((p, i) => {
        if (!(p.y > -0.01)) throw new Error(`${held} ${way} at ${since.toFixed(2)}: joint ${i} at ${p.y}`);
        if (before && p.distanceTo(before[i]!) > 0.35) throw new Error(`${held} ${way} at ${since.toFixed(2)}: joint ${i} jumps ${p.distanceTo(before[i]!).toFixed(2)} m`);
      });
      before = now;
    }
  }
});

/** Two in the sands, the second one has just died so far to the right of the first one */
function decided(far: number, holds: Held = [null, 'sword']): World {
  const world = createWorld({ arena: arenaOf('sands', 2), people: ['a', 'b'], seed: 1 }), [f, o] = world.fighters;
  Object.assign(world, { phase: 'over', winner: 0 });
  Object.assign(f!, { state: 'strike', x: 6, y: 5, angle: 0, holds });
  Object.assign(o!, { state: 'dead', x: 6 + far, y: 5 });
  return world;
}
const chestOf = (world: World) => (i: number) => ({ x: world.fighters[i]!.x - world.arena.width / 2, y: 0.14, z: world.fighters[i]!.y - world.arena.height / 2 });
function play(triumph: Triumph, world: World, seconds: number, end: Frame['end'], each: (eye: Eye) => void = () => {}): void {
  const eye = new Eye();
  eye.fit(world.arena, 1920, 1080);
  eye.ride({ x: 0, z: 0, round: 0.4, turn: 0.42, far: 5.5 });
  triumph.begin();
  for (let t = 0; t < seconds; t += numbers.STEP) {
    triumph.next({ world, seconds: numbers.STEP, end } as Frame, 1, (i) => world.fighters[i]!, chestOf(world), eye);
    eye.next(numbers.STEP, false);
    each(eye);
  }
}

test('somebody walks to whoever lies near and puts a foot there, and stays where they are when it is too far', () => {
  const triumph = new Triumph(), other = new Triumph(), seen = new Set<string>();
  for (let seed = 0; seed < 60; seed++) {
    const world = decided(2.2), f = world.fighters[0]!;
    play(triumph, world, TRIUMPH.until, { seed, match: false });
    const { at, wins } = triumph.shown(f)!;
    seen.add(wins!.way);
    expect(Math.hypot(at.x - 8.2, at.y - 5)).toBeCloseTo(wins!.way === 'boot' ? 0.6 : 2.2, 1);
    expect(f.x).toBe(6);
    play(other, decided(6), TRIUMPH.until, { seed, match: false });
    expect(other.shown(f)!.wins!.way).not.toBe('boot');
  }
  expect([...seen].sort()).toEqual(['boot', 'roar', 'sky']);
});
test('nobody walks through a wall', () => {
  const arena = { ...arenaOf('sands', 2), walls: [{ x: 7, y: 4, width: 0.5, height: 2 }] };
  expect(clear(arena, { x: 6, y: 5 }, { x: 8.2, y: 5 })).toBe(false);
  expect(clear(arena, { x: 6, y: 1 }, { x: 8.2, y: 1 })).toBe(true);
});
test('at the end of a match it begins with a jump and goes on for as long as somebody looks', () => {
  const triumph = new Triumph(), world = decided(6), f = world.fighters[0]!, first: string[] = [], last = new Vector3();
  let far = 0, turned = 0;
  play(triumph, world, 40, { seed: 3, match: true }, (eye) => {
    const now = triumph.shown(f);
    if (now?.wins && first[first.length - 1] !== now.wins.way) first.push(now.wins.way);
    if (eye.close === 1 && last.lengthSq()) far = Math.max(far, last.distanceTo(eye.camera.position));
    last.copy(eye.camera.position);
    turned = Math.max(turned, Math.abs(eye.round));
  });
  expect(first[0]).toBe('joy');
  expect(first.length).toBe(2);
  expect(triumph.stays).toBe(true);
  // No cut, and it does not go around them for ever
  expect(far).toBeLessThan(0.35);
  expect(turned).toBeLessThan(4.5);
});
test('the camera is above again before the next round', () => { expect(TRIUMPH.until + RIDE.up).toBeLessThan(numbers.LAST_KILL.time + SCORE_TIME - 0.2); });

test('whether the match is won is known before it is counted', () => {
  const match = createMatch({ people: ['a', 'b'], goal: { kind: 'first', rounds: 2 }, arenas: ['sands'], seed: 1 }), world = startRound(match);
  Object.assign(world, { phase: 'over', winner: 1 });
  expect(wonBy(match, world)).toBe(false);
  match.wins.b = 1;
  expect(wonBy(match, world)).toBe(true);
  expect(match.wins.b).toBe(1);
  world.winner = -1;
  expect(wonBy(match, world)).toBe(false);
});
