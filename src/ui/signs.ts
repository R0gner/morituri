/** Signs above the fight, nearly nothing: who is there and how many rounds they have, names while the platforms rise, "two are left", who has how many after a round. */
import { t } from '../i18n';
import type { DeviceKind } from '../input';
import { guardOf, numbers, WEAPONS, wouldTake, wrapDeltaIn, type Fighter, type Frame, type Part, type Person, type WeaponKind, type World } from '../sim';
import { fill, icon, inColor, make } from './dom';
import { glyph, type Action } from './glyph';
import { fitted, nameTag } from './name';

/**
 * What a button does is said for a moment, where the name of this person stands: so it never covers more of the field than the name.
 * Seconds: how long, and when in a fight throwing, rolling and blocking are told. Whoever has done it so often is not told again, and nobody
 * is told the same for ever.
 */
const LESSON = { lasts: 2.5, dead: 5, throws: 6, roll: 10, block: 14, done: 2, most: 6 };
/** Seconds: names above the heads */
const NAMES = { from: 0.5, fight: 3 };
const HEAD = 2.1;
/** Metres: how high somebody is, and in hundredths of the window: how high the bar is, on a screen for fingers with the hands below it, and how wide each name in it */
const TALL = 1.8, BAR = { high: 6, touch: 11, wide: 28.6, many: 21.6 };

export interface SignsOptions {
  winsOf(person: string): number;
  kindOf(person: string): DeviceKind | null;
  /** Somebody holds the button for the names */
  names(): boolean;
  /** Where something is on the screen, in pixels. null: nothing is drawn. */
  spot(x: number, y: number, height: number): { x: number; y: number } | null;
}
interface Chip {
  /** What is in both hands, and at a thing on the ground what the button does there */
  hands: HTMLElement; held: string; grab: HTMLElement; grabs: string;
  person: string; element: HTMLElement; sign: HTMLElement; head: HTMLElement; kind: DeviceKind | null; dead: boolean; raised: boolean; sits: boolean;
  /** What stands there instead of the name, and for how long still */
  said: string; left: number;
  /** What comes after it */
  next: string[];
  /** What a strike was in the last picture */
  does: string;
  /** Throwing and rolling were told in this round */
  told: Set<Word>;
}
type Word = 'walk' | 'pick' | 'swap' | 'strike' | 'bash' | 'shield' | 'block' | 'throws' | 'roll' | 'jump' | 'off' | 'stones';
/** How often somebody has done something, and was told it */
type Pupil = Record<'done' | 'heard', Partial<Record<Word, number>>>;
/** Buttons and what they do: a line like 'take:pick' */
const wordOf = (line: string): Word => line.split(':')[1] as Word;

export class Signs implements Part {
  readonly element = make('div.fight', { hidden: true });
  /** Above menus as well */
  readonly note = make('div.note', { hidden: true });
  private readonly bar = make('div.chips');
  private readonly heads = make('div.heads');
  private readonly banner = make('div.banner');
  private readonly score = make('div.score', { hidden: true });
  private chips: Chip[] = [];
  /** Who does not fight, and why */
  private waiting: readonly { person: Person; text: string }[] = [];
  private bannerFor = 0;
  /** What everybody has seen already */
  private readonly pupils = new Map<string, Pupil>();

  constructor(private readonly options: SignsOptions) { this.element.append(this.heads, this.bar, this.banner, this.score); }

  begin(world: World, people: readonly Person[]): void {
    this.score.hidden = true;
    this.bar.classList.remove('away', 'faint');
    this.say('', 0);
    this.chips = world.fighters.map((f) => this.chipOf(people.find((p) => p.id === f.person)!));
    this.heads.replaceChildren(...this.chips.map((c) => c.head));
    this.element.querySelectorAll('.grab').forEach((e) => e.remove());
    this.element.append(...this.chips.map((c) => c.grab));
    this.fill();
  }
  show({ world, seconds, events }: Frame): void {
    if (this.element.hidden) return;
    this.bannerFor -= seconds;
    if (this.bannerFor <= 0) this.banner.classList.remove('there');
    for (const e of events) if (e.type === 'twoLeft' && world.fighters.length > 2) this.say(t().ui.round.two, 1.8);
    const { phase, time } = world, named = (phase === 'rise' && time >= NAMES.from) || (phase === 'fight' && (time < NAMES.fight || this.options.names()));
    this.heads.hidden = !named;
    this.count(world, events);
    for (const chip of this.chips) this.other(chip);
    world.fighters.forEach((f, i) => {
      const chip = this.chips[i]!, dead = f.state === 'dead';
      if (named) this.place(chip.head, f.x, f.y, dead);
      if (chip.dead !== dead) { chip.dead = dead; chip.element.classList.toggle('dead', dead); Object.assign(chip, { next: dead && chip.kind ? [`${chip.kind === 'mouse' ? 'look' : 'move'} strike:stones`] : [], left: 0, does: '' }); }
      this.holds(chip, f);
      this.offers(world, f, chip);
      if (chip.kind && phase !== 'over') this.teach(world, f, chip);
      this.go(chip, seconds, phase !== 'over');
    });
    if (phase !== 'over') this.bar.classList.toggle('faint', this.isBehind(world));
  }
  /** Whoever does not fight, and why: in their own place in the bar, or in a new one behind the others */
  wait(people: readonly { person: Person; text: string }[]): void {
    this.waiting = people;
    this.fill();
  }
  private fill(): void {
    const { chips, waiting } = this, others = waiting.filter((w) => !chips.some((c) => c.person === w.person.id));
    const words = ({ person, text }: { person: Person; text: string }): HTMLElement => make('div.why', {}, make('span', {}, person.name), make('span', {}, text));
    for (const chip of chips) {
      const why = waiting.find((w) => w.person.id === chip.person);
      chip.element.querySelector('.why')?.remove();
      chip.element.classList.toggle('waits', !!why);
      if (why) chip.element.append(words(why));
    }
    this.bar.replaceChildren(...chips.map((c) => c.element), ...others.map((w) => make('div.chip.waits', {}, make('div.shield', {}, icon('shield', w.person.color)), words(w))));
    this.element.classList.toggle('many', this.bar.childElementCount > 6);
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
      make(person === winner ? 'div.place.won' : 'div.place', {}, make('div.shield', {}, icon('shield', person.color), make('b', {}, String(wins))), fitted(make('div.name', {}, person.name))))));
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
  /** What is in both hands: something for both is one picture */
  private holds(chip: Chip, { holds: [left, right] }: Fighter): void {
    const held = `${left} ${right}`;
    if (chip.held === held) return;
    chip.held = held;
    const hand = (kind: WeaponKind | null): HTMLElement => { const e = icon(kind ?? 'fist'); e.classList.toggle('none', !kind); return e; };
    chip.hands.replaceChildren(...(left && left === right ? [hand(left)] : [hand(left), hand(right)]));
  }
  /** At the thing itself: hold the button to swap, always, and that a tap picks up as long as somebody does not know it */
  private offers(world: World, f: Fighter, chip: Chip): void {
    const { tap, swap } = chip.kind && world.phase === 'fight' && f.state === 'free' ? wouldTake(world, f) : { tap: null, swap: null };
    const thing = swap ?? (this.knows(chip, 'pick') ? null : tap), word = swap ? 'swap' : 'pick', at = thing && this.options.spot(thing.x, thing.y, 0);
    chip.grab.hidden = !at;
    if (!at) return;
    if (chip.grabs !== `${word} ${chip.kind}`) { chip.grabs = `${word} ${chip.kind}`; chip.grab.replaceChildren(glyph(chip.kind!, 'take'), make('span', {}, t().ui.round[word])); }
    chip.grab.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, 90%)`;
  }
  private chipOf(person: Person): Chip {
    const wins = make('b', {}, String(this.options.winsOf(person.id))), sign = make('div.sign', { hidden: true }), hands = make('div.hands'), kind = this.options.kindOf(person.id);
    const element = make(kind ? 'div.chip.mine' : 'div.chip', {}, hands, make('div.shield', {}, icon('shield', person.color), wins), nameTag(person.name), sign), head = make('div.tag', {}, person.name);
    inColor(head, person.color);
    return { hands, held: '', grab: make('div.grab', { hidden: true }), grabs: '', person: person.id, element, sign, head, kind, dead: false, raised: false, sits: false, said: '', left: 0, next: [], does: '', told: new Set() };
  }

  /** The keyboard with or without the mouse: other buttons, and whatever nobody was told about those is told now */
  private other(chip: Chip): void {
    if (chip.kind !== 'keys' && chip.kind !== 'mouse') return;
    const kind = this.options.kindOf(chip.person);
    if (kind === chip.kind || (kind !== 'keys' && kind !== 'mouse')) return;
    Object.assign(chip, { kind, does: '', next: [], left: 0 });
    chip.told.clear();
    if (chip.dead) chip.next = [`${kind === 'mouse' ? 'look' : 'move'} strike:stones`];
  }
  private pupil({ person: id, kind }: Chip): Pupil {
    const person = `${id} ${kind}`, known = this.pupils.get(person) ?? { done: {}, heard: {} };
    this.pupils.set(person, known);
    return known;
  }
  private knows(chip: Chip, word: Word): boolean { const { done, heard } = this.pupil(chip); return (done[word] ?? 0) >= LESSON.done || (heard[word] ?? 0) >= LESSON.most; }
  /** What everybody can do by now */
  private count(world: World, events: Frame['events']): void {
    const did = (who: number, word: Word, much = 1): void => { const chip = this.chips[who]; if (chip?.kind) { const { done } = this.pupil(chip); done[word] = (done[word] ?? 0) + much; } };
    for (const e of events) switch (e.type) {
      case 'step': did(e.who, 'walk', 0.5); break;
      case 'swing': did(e.who, 'strike'); break;
      case 'pickup': did(e.who, 'pick'); break;
      case 'throw': did(e.who, 'throws'); break;
      case 'roll': did(e.who, 'roll'); break;
      case 'jump': did(e.who, 'jump');
    }
    for (const [i, f] of world.fighters.entries()) {
      const chip = this.chips[i]!, raised = f.state === 'raise';
      if (raised && !chip.raised) did(i, guardOf(f)!.by === 'shield' ? 'shield' : 'block');
      chip.raised = raised;
      // Got up by themselves, and not because it was over
      if (chip.sits && f.state === 'getup' && !events.some((e) => e.type === 'death' && e.by === i)) did(i, 'off');
      chip.sits = f.state === 'pin';
    }
  }
  /** Puts what somebody at this screen should be told now in front, and forgets what is not true any more */
  private teach(world: World, f: Fighter, chip: Chip): void {
    const { phase, time } = world, { told } = chip, once = (word: Word, line: string): void => { if (!told.has(word)) { told.add(word); chip.next.push(line); } };
    if (chip.dead) return;
    if (phase === 'rise') { if ((chip.kind === 'mouse' || chip.kind!.startsWith('keys')) && time >= NAMES.from) once('walk', 'move:walk'); return; }
    if (f.state === 'pin') {
      if (!told.has('off')) { told.add('off'); Object.assign(chip, { next: ['jump:off', ...chip.next], left: 0 }); }
      return;
    }
    if (chip.said === 'jump:off') chip.left = 0;
    if (f.state === 'free' && (chip.said === 'jump:jump' || !this.knows(chip, 'jump')) && world.fighters.some((o) => o !== f && o.state === 'down' && near(world, f, o, numbers.JUMP.far + numbers.JUMP.near))) {
      if (chip.said !== 'jump:jump') Object.assign(chip, { next: ['jump:jump', ...chip.next.filter((l) => l !== 'jump:jump')], left: 0 });
      return;
    }
    const [left, right] = f.holds, does = left && !right ? 'bash' : 'strike';
    if (chip.does !== does) {
      chip.does = does;
      once(does, `strike:${does}`);
    }
    if (left && WEAPONS[left].shield) once('shield', 'block:shield');
    if ((left || right) && time > LESSON.throws) once('throws', 'throw:throws');
    if (time > LESSON.roll) once('roll', 'roll:roll');
    if (time > LESSON.block && !told.has('shield')) once('block', 'block:block');
  }
  /** One after the other, and then the name again */
  private go(chip: Chip, seconds: number, on: boolean): void {
    chip.left -= seconds;
    if (on && chip.left > 0) return;
    let line = '';
    while (on && !line && chip.next.length) {
      const first = chip.next.shift()!, word = wordOf(first), { heard } = this.pupil(chip);
      if (this.knows(chip, word)) continue;
      heard[word] = (heard[word] ?? 0) + 1;
      line = first;
    }
    chip.left = line ? LESSON[chip.dead ? 'dead' : 'lasts'] : 0;
    this.sign(chip, line);
  }
  private sign(chip: Chip, line: string): void {
    if (chip.said === line) return;
    chip.said = line;
    chip.sign.hidden = !line;
    chip.element.classList.toggle('told', !!line);
    if (!line) return;
    const signs = line.split(':')[0]!.split(' ') as Action[];
    chip.sign.replaceChildren(...signs.map((action) => glyph(chip.kind!, action)), make('span', {}, t().ui.round[wordOf(line)]));
  }
  /** In arenas without a wall below, and in gates, people walk behind the names */
  private isBehind({ fighters }: World): boolean {
    const top = document.body.classList.contains('touch'), unit = Math.min(innerHeight / 100, innerWidth * 0.005625), count = this.bar.childElementCount;
    const wide = (count * (count > 6 ? BAR.many : BAR.wide) * unit) / 2, high = (top ? BAR.touch : BAR.high) * unit;
    return fighters.some((f) => f.state !== 'dead' && [0, TALL].some((up) => {
      const at = this.options.spot(f.x, f.y + (top ? -1 : 1) * numbers.RADIUS, up);
      return !!at && Math.abs(at.x - innerWidth / 2) < wide && (top ? at.y < high : at.y > innerHeight - high);
    }));
  }
}
const near = ({ arena }: World, a: { x: number; y: number }, b: { x: number; y: number }, far: number): boolean => {
  const [dx, dy] = wrapDeltaIn(arena, b.x - a.x, b.y - a.y);
  return dx * dx + dy * dy <= far * far;
};
