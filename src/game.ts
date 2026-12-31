/**
 * Puts it together: what the devices say goes into a stage, what happens there goes to the picture, the sound and the signs. The stage is
 * the one of this page, or the one of a server. Everything after that is the same. Knows no device, no menu and no picture.
 */
import { Landing } from './landing';
import { Local } from './net/local';
import { pack, type Source } from './net/stage';
import { closely, doing } from './report';
import { numbers, wonBy, type GameEvent, type Grade, type Input, type Match, type MatchOptions, type Part, type Person, type World } from './sim';

export { SCORE_TIME } from './net/stage';

/** After a pause of the browser not everything at once */
const LONGEST_PICTURE = 0.1;
/** Online the others went on. After so many seconds nobody wants to hear all of it at once. */
const MISSED = 1;

export interface GameOptions {
  parts: readonly Part[];
  /** What everybody does, by the id of the person. Whoever is a bot is not asked. */
  read(): ReadonlyMap<string, Input>;
  /** When all play at one screen: which shape the arena of the next round should have, `shapeOf()` the window. Without it all are 16:9. */
  shape?(): number;
  /** Somebody has won the match. The last picture stays until start() is called again. */
  over?(match: Match): void;
  /** A round is over and counted. The next one begins after SCORE_TIME. */
  roundOver?(match: Match, world: World): void;
}

export class Game {
  paused = false;
  /** How often real time, for looking at bots */
  speed = 1;
  /** false: only step() goes on, for tests */
  auto = true;
  private readonly local = new Local();
  private source: Source = this.local;
  private round = -1;
  /** This round is over and in the score */
  counted = false;
  private readonly landing = new Landing();

  constructor(private readonly options: GameOptions) { this.local.turned = () => { if (!this.online) this.turned(); }; }

  get match(): Match | null { return this.source.sure.match; }
  get world(): World | null { return this.source.sure.world; }
  /** Who plays from the next round on */
  get people(): readonly Person[] { return this.source.sure.people; }
  /** Who is in this round, also those who have left since */
  get inRound(): readonly Person[] { return this.source.sure.inRound; }
  get online(): boolean { return this.source !== this.local; }

  /** A match on this page. kept: one that has begun already, it goes on with a new round. */
  start(match: Omit<MatchOptions, 'people'>, people: readonly Person[], grade: Grade = 'middle', kept?: Match): void {
    this.source = this.local;
    this.round = -1;
    this.local.act({ t: 'start', match, people: people.slice(), grade, ...(kept && { kept }), ...(this.options.shape && { shape: this.options.shape() }) });
  }
  /** A match that somebody else counts. They call turned() after every tick. */
  watch(source: Source): void {
    if (this.source === source) return;
    this.source = source;
    this.round = -1;
    this.turned();
  }

  /** Somebody has come or left. Newcomers play from the next round on, whoever has left dies at once. Bots who make room fight on to the end of the round. */
  change(people: readonly Person[]): void { this.local.act({ t: 'people', people: people.slice() }); }

  /** The device of somebody is gone at this moment. Only at one screen, a server knows that itself. */
  shelter(person: string): void { if (!this.online) this.local.act({ t: 'shelter', person }); }

  /** Real time goes on, for every picture */
  picture(seconds: number): void {
    const real = this.paused ? 0 : Math.min(LONGEST_PICTURE, seconds);
    doing('no picture: rules');
    this.measure();
    if (this.auto && !this.online && real) this.local.pass(real * this.speed * numbers.STEPS_PER_SECOND, () => this.sample());
    this.show(real, seconds > MISSED);
  }
  /** So many steps by hand, and one picture of the end. pretended: the picture and the sound are told that this has happened as well. */
  step(count = 1, pretended: readonly GameEvent[] = []): void {
    this.auto = false;
    this.measure();
    this.local.step(count, this.sample());
    this.show(count * numbers.STEP, false, pretended);
  }
  /** The window may have changed: the round that is there keeps its arena, nobody is moved in the middle of a fight */
  private measure(): void { const { shape } = this.options; if (shape && !this.online) this.local.shape(shape()); }
  sample(): Record<string, number> { return Object.fromEntries(Array.from(this.options.read(), ([id, input]) => [id, pack(input)])); }

  /** After every tick that is sure: has a round begun, or is it over? */
  turned(): void {
    const { match, world, round, counted, inRound } = this.source.sure;
    if (!match || !world) return;
    if (round !== this.round) {
      this.round = round;
      closely();
      this.counted = false;
      this.landing.clear();
      for (const part of this.options.parts) part.begin(world, inRound);
    }
    if (!counted || this.counted) return;
    this.counted = true;
    this.options.roundOver?.(match, world);
    if (match.winner) this.options.over?.(match);
  }

  private show(seconds: number, missed: boolean, pretended: readonly GameEvent[] = []): void {
    const events = this.source.happened(), shown = this.source.shown();
    if (!shown) return;
    const { world, before, blend, slow, stage: { match, round, counted } } = shown;
    const end = world.phase === 'over' && match ? { end: { seed: match.options.seed + round * 7919, match: counted ? !!match.winner : wonBy(match, world) } } : {};
    const frame = this.landing.next({ world, before, blend, slow, seconds, events: missed ? [] : [...events, ...pretended], ...end });
    for (const part of this.options.parts) {
      doing(part.name === 'picture' ? part.name : `no picture: ${part.name ?? 'signs'}`);
      part.show(frame);
    }
    doing(null);
  }
}
