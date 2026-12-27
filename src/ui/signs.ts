/** Signs above the fight, nearly nothing: who is there and how many rounds they have, names while the platforms rise, "two are left", who has how many after a round. */
import { t } from '../i18n';
import type { DeviceKind } from '../input';
import type { Frame, Part, Person, World } from '../sim';
import { fill, icon, make } from './dom';
import { glyph } from './glyph';

/** Seconds of the fight in which somebody new sees their buttons */
const LESSON = 7;
const NAMES_FROM = 0.5, HEAD = 2.1;

export interface SignsOptions {
  winsOf(person: string): number;
  kindOf(person: string): DeviceKind | null;
  /** Where something is on the screen, in pixels. null: nothing is drawn. */
  spot(x: number, y: number, height: number): { x: number; y: number } | null;
}
interface Chip { element: HTMLElement; wins: HTMLElement; head: HTMLElement; dead: boolean }

export class Signs implements Part {
  readonly element = make('div.fight', { hidden: true });
  /** Above menus as well */
  readonly note = make('div.note', { hidden: true });
  private readonly bar = make('div.chips');
  private readonly heads = make('div.heads');
  private readonly banner = make('div.banner');
  private readonly score = make('div.score', { hidden: true });
  private readonly lessons = make('div.lessons');
  private readonly waiting = make('div.waiting', { hidden: true });
  private chips: Chip[] = [];
  private bannerFor = 0;
  /** People who have seen their buttons */
  private readonly taught = new Set<string>();

  constructor(private readonly options: SignsOptions) { this.element.append(this.heads, this.lessons, this.bar, this.banner, this.waiting, this.score); }

  begin(world: World, people: readonly Person[]): void {
    this.score.hidden = true;
    this.bar.classList.remove('away');
    this.say('', 0);
    this.chips = world.fighters.map((f) => this.chipOf(people.find((p) => p.id === f.person)!));
    this.bar.replaceChildren(...this.chips.map((c) => c.element));
    this.heads.replaceChildren(...this.chips.map((c) => c.head));
    this.lessons.replaceChildren(...this.lessonsFor(world));
    this.element.classList.toggle('many', world.fighters.length > 6);
  }
  show({ world, seconds, events }: Frame): void {
    if (this.element.hidden) return;
    this.bannerFor -= seconds;
    if (this.bannerFor <= 0) this.banner.classList.remove('there');
    for (const e of events) if (e.type === 'twoLeft' && world.fighters.length > 2) this.say(t().ui.round.two, 1.8);
    const rising = world.phase === 'rise' && world.time >= NAMES_FROM;
    this.heads.hidden = !rising;
    if (this.lessons.childElementCount && world.phase !== 'rise' && world.time > LESSON) this.lessons.replaceChildren();
    world.fighters.forEach((f, i) => {
      const chip = this.chips[i]!;
      if (rising) this.place(chip.head, f.x, f.y);
      if (chip.dead === (f.state === 'dead')) return;
      chip.dead = f.state === 'dead';
      chip.element.classList.toggle('dead', chip.dead);
    });
  }
  /** Whoever does not fight, and why */
  wait(people: readonly { person: Person; text: string }[]): void {
    this.waiting.replaceChildren(...people.map(({ person, text }) => make('span', {}, icon('shield', person.color), `${person.name}: ${text}`)));
    this.waiting.hidden = !people.length;
  }
  /** '': nothing to say */
  tell(text: string): void {
    this.note.textContent = text;
    this.note.hidden = !text;
  }
  /** After a round, on top of the last picture */
  tally(winner: Person | null, rows: readonly { person: Person; wins: number }[]): void {
    const title = make('h2', {}, winner ? fill(t().ui.round.wins, { name: winner.name }) : t().ui.round.nobody);
    this.score.replaceChildren(title, make('div.places', {}, ...rows.map(({ person, wins }) =>
      make(person === winner ? 'div.place.won' : 'div.place', {}, make('div.shield', {}, icon('shield', person.color), make('b', {}, String(wins))), make('div.name', {}, person.name)))));
    this.score.hidden = false;
    this.bar.classList.add('away');
  }

  /** Large, above the fight */
  say(text: string, seconds: number): void {
    if (text) this.banner.textContent = text;
    this.bannerFor = seconds;
    this.banner.classList.toggle('there', !!text);
  }
  private place(e: HTMLElement, x: number, y: number): void {
    const at = this.options.spot(x, y, HEAD);
    e.hidden = !at;
    if (at) e.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -165%)`;
  }
  private chipOf(person: Person): Chip {
    const wins = make('b', {}, String(this.options.winsOf(person.id))), kind = this.options.kindOf(person.id);
    // What those who are out can do: aim, and throw
    const stones = kind && make(kind === 'phone' ? 'div.stones.words' : 'div.stones', {}, glyph(kind, 'move'), glyph(kind, 'handRight'), make('span', {}, t().ui.round.stones));
    const element = make('div.chip', {}, make('div.shield', {}, icon('shield', person.color), wins), make('span.name', {}, person.name), stones);
    const head = make('div.tag', {}, person.name);
    head.style.color = person.color;
    return { element, wins, head, dead: false };
  }
  /** For whoever fights for the first time, once for every kind of device */
  private lessonsFor(world: World): HTMLElement[] {
    const kinds = new Set<DeviceKind>();
    for (const { person } of world.fighters) {
      const kind = this.options.kindOf(person);
      if (!kind || this.taught.has(person)) continue;
      this.taught.add(person);
      if (kind !== 'touch') kinds.add(kind);
    }
    const words = t().ui.round;
    // The buttons of a phone say it themselves
    const said = (kind: DeviceKind, word: string): string => (kind === 'phone' ? '' : word);
    return Array.from(kinds).slice(0, 2).map((kind) => make('div.lesson', {},
      make('span', {}, glyph(kind, 'handLeft'), glyph(kind, 'handRight'), said(kind, words.hands)), make('span', {}, glyph(kind, 'throwLeft'), glyph(kind, 'throwRight'), said(kind, words.throws)), make('span', {}, glyph(kind, 'roll'), said(kind, words.roll))));
  }
}
