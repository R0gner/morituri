/**
 * Every thing from above and close by, turning. Then what can happen to them, played with the real rules in a small arena:
 * the same second always looks the same, so that pictures can be compared.
 */
import { BoxGeometry, Group, Matrix4, type Scene } from 'three/webgpu';
import type { LabItem } from '../../labitem';
import { createWorld, numbers, remember, stepWorld, WEAPON_KINDS, WEAPONS, type Arena, type GameEvent, type Person, type Thing, type WeaponKind, type World } from '../../sim';
import { onStage, type Moving } from '../labstage';
import { ownShape, shape, type Slot } from '../models';
import { Pen } from '../pen';
import { Quads } from '../quads';
import { heldModel, Things } from './index';
import { isShield } from './kinds';

/** The colours of people.ts, and the two that are hardest: white and bright yellow */
const COLORS = ['#d8402f', '#2f6fd8', '#e5b52c', '#3da35a', '#9a4fd0', '#ef7f2d', '#35b8b8', '#e86aa6', '#ffffff', '#ffee33'];
const people: Person[] = [{ id: 'red', name: '', color: COLORS[0]!, bot: false }];

const OPEN: Arena = { id: 'lab', width: 7, height: 5, walls: [], columns: [], places: [{ x: 0.5, y: 4.5 }], boxes: [] };
const WALLED: Arena = { ...OPEN, walls: [{ x: 6.4, y: 0, width: 0.6, height: 5 }] };

interface Throw { kind: WeaponKind; x: number; y: number; angle?: number; at?: number; crossed?: number }
interface Demo { arena?: Arena; begin?(world: World): void; throws?: readonly Throw[] }

/** Plays from the beginning up to the time that is asked for, forwards only as much as is missing */
class Played implements Moving {
  readonly object = new Group();
  private readonly pen = new Pen(this.object as unknown as Scene);
  private readonly ground = new Quads({ most: 400, order: 1 });
  private readonly air = new Quads({ most: 4000, order: 3 });
  private readonly things = new Things(this.object);
  private readonly stone: Slot = ownShape('labwall', () => shape([new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 'stone']));
  private world!: World;
  private before!: ReturnType<typeof remember>;

  constructor(private readonly demo: Demo) {
    this.object.add(this.ground.mesh, this.air.mesh);
    this.again();
  }
  private again(): void {
    this.world = createWorld({ arena: this.demo.arena ?? OPEN, people: ['red'], seed: 1 });
    this.world.phase = 'fight';
    this.world.nextBox = this.world.nextSpear = Infinity;
    this.demo.begin?.(this.world);
    this.before = remember(this.world);
    this.things.begin(this.world, people);
  }
  /** Without `this`: the stage takes it out of the object */
  readonly at = (time: number): void => {
    const steps = Math.max(1, Math.ceil(time / numbers.STEP));
    if (steps < this.world.step) this.again();
    do {
      const events: GameEvent[] = [], { world, demo } = this;
      if (world.step < steps) {
        this.before = remember(world);
        for (const t of demo.throws ?? []) if (Math.round((t.at ?? 0) / numbers.STEP) === world.step) fly(world, t);
        stepWorld(world, []);
        events.push(...world.events);
      }
      this.draw(events, world.step < steps ? 1 : 1 - (steps - time / numbers.STEP));
    } while (this.world.step < steps);
  };
  private draw(events: readonly GameEvent[], blend: number): void {
    const { pen, ground, air, world, before } = this;
    pen.begin();
    ground.begin();
    air.begin();
    this.things.show({ world, before, blend: Math.min(1, Math.max(0, blend)), slow: 1, seconds: numbers.STEP, events }, { pen, ground, air });
    pen.copies = [[0, 0]];
    for (const w of world.arena.walls) pen.draw(this.stone, new Matrix4().makeScale(w.width, 1.6, w.height).setPosition(w.x + w.width / 2 - world.arena.width / 2, 0, w.y + w.height / 2 - world.arena.height / 2));
    pen.end();
    ground.end();
    air.end();
  }
}

function put(world: World, { kind, x, y, angle = 0 }: Throw, mode: Thing['mode']): Thing {
  const t: Thing = { id: world.nextThing++, kind, mode, x, y, vx: 0, vy: 0, height: mode === 'ground' ? 0 : numbers.FLIGHT.height, angle, spin: 0, owner: -1, crossed: 0, falls: 0, into: -1, passed: [] };
  world.things.push(t);
  return t;
}
function fly(world: World, from: Throw): void {
  const { speed, spin } = WEAPONS[from.kind].throw, t = put(world, from, 'air'), angle = from.angle ?? 0;
  Object.assign(t, { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, spin, owner: 0, crossed: from.crossed ?? 0 });
}

const demo = (id: string, length: number, what: Demo): LabItem => onStage({ id, group: 'things', length, make: () => new Played(what) });

/** All kinds in rows, each a little turned */
const lyingAll = (world: World): void => {
  WEAPON_KINDS.forEach((kind, i) => put(world, { kind, x: 1.4 + (i % 3) * 2.1, y: 0.9 + Math.floor(i / 3) * 1.6, angle: 0.3 + i * 2.1 }, 'ground'));
};

export const items: LabItem[] = [
  ...WEAPON_KINDS.map((kind) => onStage({
    id: kind, group: 'weapons', length: 6, models: [kind],
    make() {
      const object = new Group(), up = heldModel(kind, COLORS[0]!), flat = heldModel(kind, COLORS[1]!);
      up.position.y = isShield(kind) ? 1 : 1.1;
      up.rotation.x = isShield(kind) ? 0 : 0.35;
      flat.rotation.set(-Math.PI / 2, 0, 0);
      flat.position.set(-1, isShield(kind) ? 0.12 : 0.05, 0.4);
      const turning = new Group().add(up);
      object.add(turning, flat);
      return { object, at: (time) => { turning.rotation.y = (time / 6) * Math.PI * 2; } };
    },
  })),
  ...(['roundShield', 'largeShield'] as const).map((kind) => onStage({
    id: `${kind}Colors`, group: 'weapons', length: 0,
    make() {
      const object = new Group();
      COLORS.forEach((color, i) => {
        const one = heldModel(kind, color);
        one.rotation.set(Math.PI / 2, 0, 0);
        one.position.set((i % 5 - 2) * 0.95, 0.15, i < 5 ? -0.65 : 0.65);
        object.add(one);
      });
      return object;
    },
  })),
  demo('lying', 8, { begin: lyingAll }),
  demo('turning', 1.6, { throws: [{ kind: 'sword', x: 0.6, y: 0.8 }, { kind: 'axe', x: 0.6, y: 1.9 }, { kind: 'greatsword', x: 0.6, y: 3 }, { kind: 'halberd', x: 0.6, y: 4.2 }] }),
  demo('points', 1.6, { throws: [{ kind: 'spear', x: 0.6, y: 0.8 }, { kind: 'longSpear', x: 0.6, y: 1.9 }, { kind: 'roundShield', x: 0.6, y: 3 }, { kind: 'largeShield', x: 0.6, y: 4.1 }, { kind: 'stone', x: 0.6, y: 2.4 }] }),
  demo('walls', 2.5, {
    arena: WALLED,
    throws: [{ kind: 'spear', x: 1, y: 0.8 }, { kind: 'longSpear', x: 1, y: 1.6, angle: 0.25 }, { kind: 'axe', x: 1, y: 2.8, angle: 0.2 }, { kind: 'roundShield', x: 1, y: 4, angle: -0.3 }, { kind: 'sword', x: 1, y: 4.2 }],
  }),
  demo('stands', 3, {
    begin(world) {
      world.stones.push({ x: 2, y: 1.6, from: 0, landsIn: numbers.STONE.shadow, kind: 'stone' }, { x: 5, y: 1.6, from: -1, landsIn: numbers.STONE.shadow, kind: 'spear' }, { x: 3.4, y: 3.6, from: -1, landsIn: numbers.STONE.shadow + 0.4, kind: 'spear' });
    },
  }),
];

