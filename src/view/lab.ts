/** What stands in the arenas, one by one, and a hatch that opens, in #lab. Everything as the game draws it. */
import { Group, Matrix4, type Scene } from 'three/webgpu';
import type { LabItem } from '../labitem';
import { createWorld, numbers, remember, stepWorld, type Arena, type World } from '../sim';
import { moodOf } from './arenas';
import { OBJECTS } from './arenas/solids';
import { crate, Hatches } from './hatches';
import { onStage, type Moving } from './labstage';
import type { Slot } from './models';
import { Pen } from './pen';
import { Quads } from './quads';
import { Things } from './things';

const PLACE = new Matrix4();
function standing(id: string, slot: () => Slot): LabItem {
  return onStage({
    id, group: 'arena', length: 0,
    make() {
      const object = new Group(), pen = new Pen(object as unknown as Scene), { cloth } = moodOf('sands');
      return { object, at() { pen.begin(); pen.draw(slot(), PLACE, cloth); pen.end(); } };
    },
  });
}

const ARENA: Arena = { id: 'lab', width: 12, height: 12, walls: [], columns: [], places: [{ x: 1, y: 1 }], boxes: [{ x: 6, y: 6 }] };
/** With the real rules: it trembles, a box comes up, opens, and goes down again */
class Opening implements Moving {
  readonly object = new Group();
  private readonly pen = new Pen(this.object as unknown as Scene);
  private readonly ground = new Quads({ most: 100, order: 1 });
  private readonly air = new Quads({ most: 400, order: 3 });
  private readonly things = new Things(this.object);
  private readonly hatches = new Hatches(this.object);
  private world!: World;
  private before!: ReturnType<typeof remember>;
  constructor() { this.object.add(this.ground.mesh, this.air.mesh); this.again(); }
  private again(): void {
    this.world = createWorld({ arena: ARENA, people: ['a'], seed: 1 });
    this.world.phase = 'fight';
    this.world.nextBox = this.world.nextSpear = Infinity;
    this.world.boxes = [{ ...ARENA.boxes[0]!, inside: 'greatsword', opensIn: 1.5 }];
    this.before = remember(this.world);
    this.things.begin(this.world, []);
    this.hatches.begin(this.world);
  }
  readonly at = (time: number): void => {
    const steps = Math.max(1, Math.ceil(time / numbers.STEP));
    if (steps < this.world.step) this.again();
    do {
      const { world } = this, plays = world.step < steps;
      if (plays) { this.before = remember(world); stepWorld(world, []); }
      this.draw(plays, world.step < steps ? 1 : 1 - (steps - time / numbers.STEP));
    } while (this.world.step < steps);
  };
  private draw(plays: boolean, blend: number): void {
    const { pen, ground, air, world, before, hatches } = this, frame = { world, before, blend: Math.min(1, Math.max(0, blend)), slow: 1, seconds: numbers.STEP, events: plays ? world.events : [] };
    pen.begin();
    ground.begin();
    air.begin();
    hatches.next(frame, () => {});
    this.things.show(hatches.others(frame), { pen, ground, air });
    hatches.draw(frame, pen);
    pen.end();
    ground.end();
    air.end();
  }
}

export const items: LabItem[] = [
  onStage({ id: 'hatch', group: 'arena', length: 3.5, make: () => new Opening() }),
  ...Object.entries({ crate, ...OBJECTS }).map(([id, slot]) => standing(id, slot)),
];
