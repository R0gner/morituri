/** Everybody at one screen: the same stage as online, with nobody to wait for. What is pressed counts in the next tick. */
import { remember, type Before, type GameEvent } from '../sim';
import { createStage, follow, slowOf, tick, type Act, type Shown, type Source } from './stage';

/** So close before a tick is due it is done: a screen with 60 pictures per second gets exactly one for each */
const ALMOST = 1e-4;

export class Local implements Source {
  readonly sure = createStage();
  turned = (): void => {};
  private before: Before = { step: 0, fighters: [], things: new Map() };
  private events: GameEvent[] = [];
  /** The part of a tick that is left over */
  private rest = 0;
  private byHand = false;

  /** At once, also while it stands still */
  act(act: Act): void {
    const { round } = this.sure;
    follow(this.sure, act);
    this.after(round);
  }
  /** The arena of the next round has this shape. The one that is there stays as it is. */
  shape(shape: number): void { if (this.sure.match) this.sure.match.shape = shape; }
  pass(ticks: number, sample: () => Readonly<Record<string, number>>): void {
    this.byHand = false;
    this.rest += ticks;
    if (this.rest < 1 - ALMOST) return;
    const inputs = sample();
    while (this.rest >= 1 - ALMOST) { this.rest = Math.max(0, this.rest - 1); this.one(inputs); }
  }
  /** So many steps of the rules, however long they take. While only bots are left they come in twos. */
  step(count: number, inputs: Readonly<Record<string, number>>): void {
    for (let i = 0; i < count && this.sure.world; i++) for (let done = false; !done;) done = this.one(inputs);
    this.rest = 0;
    this.byHand = true;
  }
  happened(): GameEvent[] { return this.events.splice(0); }
  shown(): Shown | null {
    const { sure, before } = this, slow = slowOf(sure);
    return sure.world && { stage: sure, world: sure.world, before, blend: this.byHand ? 1 : Math.min(1, sure.rest + this.rest * Math.min(1, slow)), slow };
  }

  /** Whether the rules have done a step in it */
  private one(inputs: Readonly<Record<string, number>>): boolean {
    const { round } = this.sure;
    let done = false;
    tick(this.sure, { inputs }, (e) => this.events.push(e), (world, first) => { if (first) this.before = remember(world); done = true; });
    this.after(round);
    return done;
  }
  private after(round: number): void {
    if (this.sure.round !== round && this.sure.world) {
      this.before = remember(this.sure.world);
      this.events = [];
      this.rest = 0;
    }
    this.turned();
  }
}
