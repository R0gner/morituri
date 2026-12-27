/** From the page into the fight and back: which menu is open, who plays, what happens when somebody comes, leaves or presses pause. */
import { Game } from './game';
import { t } from './i18n';
import { isWay, KEYBOARD, TOUCH, type Command, type Devices, type DeviceKind } from './input';
import type { Lobby } from './lobby';
import { LobbyRoster, MOST, PageRoster, withBots } from './people';
import { ARENAS, type Input, type Match, type Part, type Person, type World } from './sim';
import { Deeds, endScreen, icon, isTouch, make, Menu, options, pauseScreen, Signs, startScreen, type Row, type Screen, type Ways } from './ui';

/** Real seconds in which a press does not count, because it was meant for something else: the last blow, or the place that was just taken */
const DEAF = { end: 0.8, join: 0.45 };
/** The fight behind the menu */
const BEHIND = 6;

export interface FlowOptions {
  /** Signs go in here */
  place: HTMLElement;
  lobby: Lobby | null;
  devices: Devices;
  parts: readonly Part[];
  spot: ((x: number, y: number, height?: number) => { x: number; y: number }) | null;
  seed: number | null;
  arena: string | null;
  /** Held by tests */
  held: ReadonlyMap<string, Input>;
}
type State = 'menu' | 'fight' | 'end';

export class Flow {
  readonly game: Game;
  readonly roster: LobbyRoster | PageRoster;
  state: State = 'menu';
  readonly menu = new Menu();
  private readonly signs: Signs;
  private readonly corner: HTMLElement;
  private readonly deeds = new Deeds();
  private readonly page: PageRoster | null;
  private readonly ways: Ways;
  /** Where the menu begins again after every change */
  private base: Screen | null = null;
  private kind: DeviceKind = 'keys';
  private deaf = 0;
  /** Everybody of the match, also whoever has left */
  private readonly known = new Map<string, Person>();
  private away = '';

  constructor(private readonly options: FlowOptions) {
    const { lobby, devices, place } = options;
    this.page = lobby ? null : new PageRoster((d) => devices.has(d));
    this.roster = this.page ?? new LobbyRoster(lobby!);
    this.signs = new Signs({
      winsOf: (p) => this.game.match?.wins[p] ?? 0,
      kindOf: (p) => { const d = this.roster.deviceOf(p); return d && this.state === 'fight' ? devices.kind(d) : null; },
      spot: options.spot ?? (() => null),
    });
    this.game = new Game({
      parts: [...options.parts, this.deeds, this.signs],
      read: () => this.read(),
      roundOver: (m) => this.roundOver(m),
      over: (m) => this.over(m),
    });
    this.ways = {
      fight: () => this.fight(), toMenu: () => this.toMenu(), goOn: () => this.goOn(),
      rules: () => undefined, settings: () => undefined, how: () => undefined,
      leave: lobby ? () => lobby.leave() : null,
      join: (touch) => this.join(touch ? TOUCH : KEYBOARD),
      second: () => { this.page?.split(); this.refresh(); },
      recolor: (p) => { this.page?.recolor(p); this.refresh(); },
      rename: (p) => { this.page?.rename(p); this.refresh(); },
      out: (p) => { this.page?.leave(p); this.refresh(); },
    };
    this.corner = make('div.corner', {}, this.small('pause', t().ui.pause.title, () => { if (this.state === 'fight') this.pause(); }), lobby && this.small('leave', t().back, () => lobby.leave()));
    place.append(this.signs.element, this.menu.element, this.corner);
    if (isTouch()) document.body.classList.add('touch');
    lobby?.on('group', () => this.changed());
    lobby?.on('pause', () => this.still());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'fight') this.pause(); });
    this.toMenu();
  }

  /** For every picture */
  picture(seconds: number): void {
    this.deaf -= seconds;
    for (const command of this.options.devices.commands(seconds)) this.command(command);
    this.look();
    this.game.picture(seconds);
  }

  fight(now = false): void {
    if ((this.deaf > 0 && !now) || !this.roster.people().length) return;
    this.state = 'fight';
    this.deeds.clear();
    this.known.clear();
    this.close();
    this.signs.element.hidden = false;
    const { arena, seed } = this.options, on = ARENAS.map((a) => a.id).filter((id) => (arena ? id === arena : !options.without.includes(id)));
    this.game.start({ goal: { ...options.goal }, arenas: on.length ? on : ARENAS.map((a) => a.id), seed: seed ?? Date.now() }, this.fighters(), options.grade);
    this.look();
  }
  toMenu(): void {
    this.state = 'menu';
    this.signs.element.hidden = true;
    this.behind();
    this.open(this.startScreen());
  }
  /** Bots fight behind the menu */
  behind(people = BEHIND): void {
    const { seed, arena } = this.options;
    this.game.start({ goal: { kind: 'first', rounds: 999 }, arenas: arena ? [arena] : ARENAS.map((a) => a.id), seed: seed ?? Date.now() }, withBots([], people));
    this.still();
  }
  /** Only bots, with signs and without a menu, for looking at them */
  watch(people: number): void {
    this.state = 'fight';
    this.close();
    this.signs.element.hidden = false;
    this.behind(people);
  }
  pause(): void {
    if (this.state !== 'fight' || this.menu.open) return;
    this.open(this.pauseScreen());
  }
  private goOn(): void {
    // Nobody waits for somebody who is gone. When their device is back they are in the next round.
    for (const p of this.roster.missing()) this.roster.without(p.id);
    this.close();
    this.changed();
  }
  join(device: string): void {
    if (!this.page?.join(device)) return;
    this.deaf = Math.max(this.deaf, DEAF.join);
    this.kind = this.options.devices.kind(device);
    this.changed();
  }

  private command({ device, what }: Command): void {
    if (this.options.lobby?.paused) return;
    this.kind = this.options.devices.kind(device);
    const { menu, page } = this;
    if (page && !page.personOf(device) && !isWay(what) && (device !== KEYBOARD || what === 'ok') && (this.state !== 'menu' || menu.top === this.base)) { this.join(device); return; }
    if (!menu.open) { if (what === 'pause') this.pause(); return; }
    if (this.state === 'menu' && page && menu.top === this.base) {
      const person = page.personOf(device);
      if (person && what === 'color') { this.ways.recolor(person); return; }
      if (person && what === 'name') { this.ways.rename(person); return; }
      if (person && what === 'back') { this.ways.out(device === KEYBOARD ? page.lastAtKeys() ?? person : person); return; }
    }
    menu.command(what);
  }

  /** What everybody does. Nobody here: their fighter stands still. */
  private read(): ReadonlyMap<string, Input> {
    const out = new Map<string, Input>();
    if (this.state === 'fight') for (const { id } of this.roster.people()) {
      const device = this.roster.deviceOf(id);
      if (device) out.set(id, this.options.devices.read(device));
    }
    for (const [id, input] of this.options.held) out.set(id, input);
    return out;
  }

  /** People, and bots in the free places. Alone nobody can fight. */
  private fighters(): Person[] {
    const people = this.roster.people(), many = Math.min(MOST, Math.max(options.fill, 2)), all = withBots(people, Math.max(0, many - people.length));
    for (const p of all) this.known.set(p.id, { ...p });
    return all;
  }
  /** Somebody has come or left, or is called something else */
  private changed(): void {
    if (this.state === 'fight' && !this.roster.people().length && this.roster.missing().length === 0) { this.toMenu(); return; }
    if (this.state === 'fight' && this.game.match) {
      const next = this.fighters();
      if (next.map((p) => p.id).join() !== this.game.match.people.join()) this.game.change(next);
    }
    this.refresh();
  }
  /** Every picture: is the controller of somebody gone? */
  private look(): void {
    const missing = this.roster.missing(), now = missing.map((p) => p.id).join();
    if (now === this.away) return;
    const more = missing.some((p) => !this.away.split(',').includes(p.id));
    this.away = now;
    if (this.state === 'fight' && more && !this.menu.open) this.pause();
    else this.refresh();
  }
  /** The menu below all others, drawn anew */
  private refresh(): void {
    if (!this.base) return;
    const next = this.state === 'menu' ? this.startScreen() : this.state === 'fight' ? this.pauseScreen() : null;
    if (!next) return;
    const old = this.base;
    this.base = next;
    this.menu.replace(old, next);
  }
  private open(screen: Screen): void { this.base = screen; this.menu.show(screen); this.still(); }
  private close(): void { this.base = null; this.menu.show(null); this.options.devices.hush(); this.still(); }
  private still(): void {
    this.corner.hidden = this.menu.open;
    this.game.paused = !!this.options.lobby?.paused || (this.state === 'fight' && this.menu.open);
  }

  private startScreen(): Screen {
    const people = this.roster.people(), { page } = this;
    return startScreen({ people, bots: this.fighters().slice(people.length), fixed: this.roster.fixed, second: page?.keyboards === 1 && people.length < MOST && !isTouch(), most: MOST, kind: this.kind }, this.ways);
  }
  private pauseScreen(): Screen { return pauseScreen(this.roster.missing(), this.kind, this.ways); }

  private rows(match: Match): Row[] {
    return match.people.map((id) => ({ person: this.known.get(id)!, wins: match.wins[id] ?? 0 })).filter((r) => r.person);
  }
  private roundOver(match: Match): void {
    const world = this.game.world as World, winner = world.fighters[world.winner]?.person;
    this.deeds.counted(world);
    if (this.state === 'fight' && !match.winner) this.signs.tally(this.rows(match).find((r) => r.person.id === winner)?.person ?? null, this.rows(match));
  }
  private over(match: Match): void {
    if (this.state !== 'fight') return;
    this.state = 'end';
    this.signs.element.hidden = true;
    this.deaf = DEAF.end;
    const rows = this.rows(match).sort((a, b) => b.wins - a.wins);
    this.open(endScreen({ winner: this.known.get(match.winner!) ?? null, rows, deeds: this.deeds.lines(), kind: this.kind }, this.ways));
    this.tell(match);
  }
  /** Only people count in the lobby, bots are nobody */
  private tell(match: Match): void {
    const { lobby } = this.options;
    if (!lobby) return;
    const people = match.people.filter((id) => !this.known.get(id)?.bot), winner = people.includes(match.winner!) ? match.winner : null;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    lobby.result({ match: id, together: false, rounds: match.round, points: this.deeds.pointsOf(people, winner), winners: winner ? [winner] : [] });
  }
  private small(name: string, label: string, onclick: () => void): HTMLButtonElement {
    const e = make('button', { type: 'button', tabIndex: -1, onclick }, icon(name));
    e.setAttribute('aria-label', label);
    e.title = label;
    return e;
  }
}
