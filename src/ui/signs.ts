/** Signs above the fight, nearly nothing: who is there and how many rounds they have, names while the platforms rise, "two are left", who has how many after a round. */
import { t } from '../i18n';
import type { DeviceKind } from '../input';
import { numbers, WEAPONS, wrapDeltaIn, type Fighter, type Frame, type Part, type Person, type World } from '../sim';
import { fill, icon, make } from './dom';
import { glyph, type Action } from './glyph';

/** Seconds of a fight: whoever is new sees what their hands do, after that how to throw and roll. In their first rounds only. */
const LESSON = { hands: 9, throws: 14, rounds: 2 };
/** So often somebody is told that they can jump on whoever is down */
const JUMPS = 2;
/** Seconds: names above the heads, and what the dead can do */
const NAMES = { from: 0.5, fight: 3 }, STONES = 7;
const HEAD = 2.1;
/** Metres: so close to the edge somebody may be behind the names, if these cover so much of the field */
const BEHIND = 1, COVERED = 0.2;

export interface SignsOptions {
  winsOf(person: string): number;
  kindOf(person: string): DeviceKind | null;
  /** Somebody holds the button for the names */
  names(): boolean;
  /** Where something is on the screen, in pixels. null: nothing is drawn. */
  spot(x: number, y: number, height: number): { x: number; y: number } | null;
}
interface Chip { person: string; element: HTMLElement; sign: HTMLElement; said: string; head: HTMLElement; kind: DeviceKind | null; dead: boolean; deadFor: number }
interface Pupil { rounds: number; jumps: number }

export class Signs implements Part {
  readonly element = make('div.fight', { hidden: true });
  /** Above menus as well */
  readonly note = make('div.note', { hidden: true });
  private readonly bar = make('div.chips');
  private readonly heads = make('div.heads');
  private readonly banner = make('div.banner');
  private readonly score = make('div.score', { hidden: true });
  private readonly waiting = make('div.waiting', { hidden: true });
  private chips: Chip[] = [];
  private bannerFor = 0;
  /** What everybody has seen already */
  private readonly pupils = new Map<string, Pupil>();

  constructor(private readonly options: SignsOptions) { this.element.append(this.heads, this.bar, this.banner, this.waiting, this.score); }

  begin(world: World, people: readonly Person[]): void {
    this.score.hidden = true;
    this.bar.classList.remove('away', 'faint');
    this.say('', 0);
    this.chips = world.fighters.map((f) => this.chipOf(people.find((p) => p.id === f.person)!));
    this.bar.replaceChildren(...this.chips.map((c) => c.element));
    this.heads.replaceChildren(...this.chips.map((c) => c.head));
    this.element.classList.toggle('many', world.fighters.length > 6);
    if (this.element.hidden) return;
    for (const { person, kind } of this.chips) if (kind) { const p = this.pupils.get(person) ?? { rounds: 0, jumps: 0 }; p.rounds++; this.pupils.set(person, p); }
  }
  show({ world, seconds, events }: Frame): void {
    if (this.element.hidden) return;
    this.bannerFor -= seconds;
    if (this.bannerFor <= 0) this.banner.classList.remove('there');
    for (const e of events) if (e.type === 'twoLeft' && world.fighters.length > 2) this.say(t().ui.round.two, 1.8);
    const { phase, time } = world, named = (phase === 'rise' && time >= NAMES.from) || (phase === 'fight' && (time < NAMES.fight || this.options.names()));
    let signs = 0;
    this.heads.hidden = !named;
    world.fighters.forEach((f, i) => {
      const chip = this.chips[i]!, dead = f.state === 'dead';
      if (named) this.place(chip.head, f.x, f.y, dead);
      if (chip.dead !== dead) { chip.dead = dead; chip.deadFor = 0; chip.element.classList.toggle('dead', dead); }
      chip.deadFor += seconds;
      this.sign(chip, this.signFor(world, f, chip));
      if (chip.said) signs++;
    });
    // One after the other: whoever fights comes first
    this.waiting.hidden = !this.waiting.childElementCount || signs > 0;
    if (phase !== 'over') this.bar.classList.toggle('faint', this.isBehind(world));
  }
  /** Whoever does not fight, and why. Seen as soon as nobody else is told something. */
  wait(people: readonly { person: Person; text: string }[]): void {
    this.waiting.replaceChildren(...people.map(({ person, text }) => make('span', {}, icon('shield', person.color), `${person.name}: ${text}`)));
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
  private place(e: HTMLElement, x: number, y: number, dead: boolean): void {
    const at = dead ? null : this.options.spot(x, y, HEAD);
    e.hidden = !at;
    if (at) e.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -165%)`;
  }
  private chipOf(person: Person): Chip {
    const wins = make('b', {}, String(this.options.winsOf(person.id))), sign = make('div.sign', { hidden: true });
    const element = make('div.chip', {}, make('div.shield', {}, icon('shield', person.color), wins), make('span.name', {}, person.name), sign), head = make('div.tag', {}, person.name);
    head.style.color = person.color;
    return { person: person.id, element, sign, said: '', head, kind: this.options.kindOf(person.id), dead: false, deadFor: 0 };
  }

  /** What somebody at this screen should be told now: lines of signs and a word, or '' */
  private signFor(world: World, f: Fighter, chip: Chip): string {
    const { kind } = chip, pupil = this.pupils.get(chip.person), { phase, time } = world;
    if (!kind || !pupil || phase === 'over') return '';
    if (chip.dead) return chip.deadFor < STONES ? 'move handRight:stones' : '';
    const keys = kind.startsWith('keys'), jumps = 'jump:jump';
    if (f.state === 'free' && (chip.said === jumps || pupil.jumps < JUMPS) && world.fighters.some((o) => o !== f && o.state === 'down' && near(world, f, o, numbers.JUMP.reach))) {
      if (chip.said !== jumps) pupil.jumps++;
      return jumps;
    }
    if (pupil.rounds > LESSON.rounds || time > LESSON.throws) return '';
    if (phase === 'rise') return keys && time >= NAMES.from ? 'move:walk' : '';
    if (time > LESSON.hands) return 'throwLeft throwRight:throws|roll:roll';
    const does = f.holds.map((held) => {
      if (held) return WEAPONS[held].shield ? 'shield' : 'strike';
      return world.things.some((o) => o.mode !== 'air' && near(world, f, o, numbers.PICKUP_REACH)) ? 'pick' : 'strike';
    });
    return does[0] === does[1] ? `handLeft handRight:${does[0]!}` : `handLeft:${does[0]!}|handRight:${does[1]!}`;
  }
  private sign(chip: Chip, text: string): void {
    if (chip.said === text) return;
    chip.said = text;
    chip.sign.hidden = !text;
    const words = t().ui.round;
    chip.sign.replaceChildren(...text.split('|').filter(Boolean).map((line) => {
      const [signs, word] = line.split(':') as [string, keyof typeof words];
      return make('span', {}, ...signs.split(' ').map((s) => glyph(chip.kind!, s as Action)), words[word]);
    }));
  }
  /** In arenas without a wall below people walk behind the names */
  private isBehind({ arena, fighters }: World): boolean {
    const top = document.body.classList.contains('touch'), unit = Math.min(innerHeight / 100, innerWidth * 0.005625), high = 6 * unit;
    if (!fighters.some((f) => (top ? f.y : arena.height - f.y) < BEHIND)) return false;
    const edge = this.options.spot(arena.width / 2, top ? 0 : arena.height, 0), inside = this.options.spot(arena.width / 2, top ? 1 : arena.height - 1, 0);
    if (!edge || !inside) return false;
    const covered = top ? high - edge.y : edge.y - (innerHeight - high);
    return covered > COVERED * Math.abs(edge.y - inside.y);
  }
}
const near = ({ arena }: World, a: { x: number; y: number }, b: { x: number; y: number }, far: number): boolean => {
  const [dx, dy] = wrapDeltaIn(arena, b.x - a.x, b.y - a.y);
  return dx * dx + dy * dy <= far * far;
};
