/**
 * A head goes on and does not go back and forth. Screens show 60, 75, 144 or 165 pictures per second and the rules know 60, so whatever is
 * taken from a step and not blended comes in jumps, and somebody who walks evenly has two faces next to each other (#45).
 * The whole picture as the game makes it, only that nobody draws it.
 */
import { expect, test, vi } from 'vitest';
import { Quaternion, Vector3 } from 'three/webgpu';
import { Game } from '../../../src/game';
import { Figure } from '../../../src/view/fighter/figure';
import { place, stub } from './headless';

vi.mock('../../../src/view/renderer', () => ({
  createRenderer: async () => ({ info: { render: {}, memory: {} }, setPixelRatio() {}, setSize() {}, setRenderTarget() {}, compileAsync: async () => {}, render() {}, setAnimationLoop() {}, dispose() {} }),
  wayOf: () => 'webgl', instead: async () => '', readable() {},
}));
vi.mock('../../../src/view/fighter/model', async (original) => ({ ...(await original<object>()), makeMesh: async () => new (await import('three/webgpu')).Object3D(), loadShape: async () => null }));
stub();

/** So far back is seen: centimetres and degrees from one picture to the next. Once is a blow, in every picture is a fault. */
const SEEN = 0.25, OFTEN = 5;

interface Seen { at: Vector3; turn: Quaternion; went: Vector3; turned: Vector3; row: number }

test.each([75, 144, 165])('nobody has two faces at %i pictures per second', async (rate) => {
  const { createView } = await import('../../../src/view'), heads = new Map<Figure, Seen>(), found: string[] = [];
  let picture = 0, looked = 0;
  const own = Figure.prototype.show;
  Figure.prototype.show = function (f, ...rest) {
    own.call(this, f, ...rest);
    const at = new Vector3().setFromMatrixPosition(this.head), turn = new Quaternion().setFromRotationMatrix(this.head), last = heads.get(this);
    const by = last ? turn.clone().multiply(last.turn.clone().invert()) : new Quaternion(), sign = by.w < 0 ? -1 : 1;
    const went = last ? at.clone().sub(last.at).multiplyScalar(100) : new Vector3(), turned = new Vector3(by.x, by.y, by.z).multiplyScalar(sign * 2 * (180 / Math.PI));
    const back = (now: Vector3, before: Vector3): number => (now.dot(before) < 0 ? Math.min(now.length(), before.length()) : 0);
    const row = last && Math.max(back(went, last.went), back(turned, last.turned)) > SEEN ? last.row + 1 : 0;
    looked++;
    if (row === OFTEN) found.push(`picture ${picture}, fighter ${f.id}, ${f.state} for ${f.time.toFixed(2)} s`);
    heads.set(this, { at, turn, went, turned, row });
  };
  try {
    const view = await createView(place, '', null), game = new Game({ parts: [view], read: () => new Map() });
    const people = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, name: `b${i}`, color: '#d8402f', bot: true }));
    game.start({ goal: { kind: 'first', rounds: 2 }, arenas: ['sands'], seed: 1 } as never, people);
    // A browser is never quite even
    for (; picture < rate * 20; picture++) game.picture((1 / rate) * (1 + 0.04 * Math.sin(picture * 7.3)));
  } finally { Figure.prototype.show = own; }
  expect(looked).toBeGreaterThan(rate * 100);
  expect(found).toEqual([]);
}, 30000);
