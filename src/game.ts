/** Puts it together: the loop, the rounds of a match, who plays. Knows no device, no menu and no picture, it is given all of them. */
import { botInput, createBrain, createMatch, endRound, numbers, remember, startRound, stepWorld, type Before, type Brain, type GameEvent, type Input, type Match, type MatchOptions, type Part, type Person, type World } from './sim';

/** After a pause of the browser not everything at once */
const LONGEST_PICTURE = 0.1;
/** So close before a step is due it is done: a screen with 60 pictures per second gets exactly one for each */
const ALMOST = 1e-6;

export interface GameOptions {
  parts: readonly Part[];
  /** What everybody does, by the id of the person. Whoever is a bot is not asked. */
  read(): ReadonlyMap<string, Input>;
  /** Somebody has won the match. The last picture stays until start() is called again. */
  over?(match: Match): void;
  /** A round is over and counted */
  roundOver?(match: Match): void;
}

export class Game {
  match: Match | null = null;
  world: World | null = null;
  paused = false;
  /** How often real time, for looking at bots */
  speed = 1;
  /** false: only step() goes on, for tests */
  auto = true;
  private people: Person[] = [];
  private brains = new Map<string, Brain>();
  private before: Before = { fighters: [], things: new Map() };
  private events: GameEvent[] = [];
  private rest = 0;
  private overFor = 0;

  constructor(private readonly options: GameOptions) {}

  start(match: Omit<MatchOptions, 'people'>, people: readonly Person[]): void {
    this.people = people.slice();
    this.match = createMatch({ ...match, people: people.map((p) => p.id) });
    this.brains = new Map();
    this.nextRound();
  }
  stop(): void { this.match = this.world = null; }

  /** Somebody has come or left. They play from the next round on; now: a new round begins at once. */
  change(people: readonly Person[], now = false): void {
    this.people = people.slice();
    if (!this.match) return;
    this.match.people = people.map((p) => p.id);
    if (now && people.length) this.nextRound();
  }

  /** Real time goes on, for every picture */
  picture(seconds: number): void {
    const { world } = this;
    if (!world) return;
    const real = this.paused ? 0 : Math.min(LONGEST_PICTURE, seconds);
    if (this.auto) this.pass(real * this.speed);
    this.show(real);
  }

  /** So many steps by hand, and one picture of the end */
  step(count = 1, inputs: ReadonlyMap<string, Input> = this.options.read()): void {
    this.auto = false;
    for (let i = 0; i < count; i++) this.once(inputs);
    this.rest = numbers.STEP;
    this.show(count * numbers.STEP);
  }

  private pass(seconds: number): void {
    this.rest += seconds * this.slow();
    if (this.rest >= numbers.STEP - ALMOST) {
      const inputs = this.options.read();
      while (this.rest >= numbers.STEP - ALMOST) { this.rest = Math.max(0, this.rest - numbers.STEP); this.once(inputs); }
    }
  }

  private once(inputs: ReadonlyMap<string, Input>): void {
    const world = this.world!;
    this.before = remember(world);
    stepWorld(world, world.fighters.map((f) => this.inputOf(world, f.id, f.person, inputs)));
    this.events.push(...world.events);
    if (world.phase !== 'over') return;
    // In real seconds, a step takes longer now
    this.overFor += numbers.STEP / this.slow();
    if (this.overFor >= numbers.LAST_KILL.time) this.finishRound(world);
  }
  private inputOf(world: World, who: number, person: string, inputs: ReadonlyMap<string, Input>): Input {
    if (!this.people.find((p) => p.id === person)?.bot) return inputs.get(person) ?? NOTHING;
    let brain = this.brains.get(person);
    if (!brain) this.brains.set(person, brain = createBrain('middle', this.match!.options.seed + who));
    return botInput(world, who, brain);
  }

  private show(seconds: number): void {
    const { world, before, events } = this;
    if (!world) return;
    this.events = [];
    const blend = Math.min(1, this.rest / numbers.STEP);
    for (const part of this.options.parts) part.show({ world, before, blend, slow: this.slow(), seconds, events });
  }
  private slow(): number { return this.world?.phase === 'over' ? numbers.LAST_KILL.slow : 1; }

  private finishRound(world: World): void {
    const match = this.match!;
    if (match.winner) return;
    endRound(match, world);
    this.options.roundOver?.(match);
    if (match.winner) this.options.over?.(match);
    else this.nextRound();
  }
  private nextRound(): void {
    const world = startRound(this.match!);
    this.world = world;
    this.before = remember(world);
    this.events = [];
    this.rest = this.overFor = 0;
    for (const part of this.options.parts) part.begin(world, this.people);
  }
}

const NOTHING: Input = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, hand: [false, false], throw: [false, false], roll: false, jump: false };
