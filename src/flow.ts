/** From the page into the fight and back: which menu is open, who plays, what happens when somebody comes, leaves or presses pause. */
import { Aim } from './aim';
import { Game } from './game';
import { FullScreen } from './fullscreen';
import { setLanguage, t } from './i18n';
import { isWay, KEYBOARD, TOUCH, type Command, type Devices, type DeviceKind } from './input';
import type { Kept } from './kept';
import { Line, type LineState } from './line';
import type { Lobby } from './lobby';
import { CODE_ALPHABET, CODE_LENGTH, isCode, readCode } from './net/codes';
import { LobbyRoster, MOST, OnlineRoster, PageRoster, withBots } from './people';
import type { Member } from './net/messages';
import { leaderOf, missingOf, type Chooser } from './net/ready';
import { linkTo, RoomTable } from './room';
import { ARENAS, endRound, numbers, shapeOf, somebodyDown, somethingNear, type Input, type Match, type Part, type Person, type World } from './sim';
import { choose, codeScreen, creditsScreen, Deeds, endScreen, fill, Fps, homeScreen, howScreen, icon, inviteScreen, isTouch, leaveScreen, make, Menu, movedScreen, News, onlineScreen, onOptions, options, pauseScreen, personScreen, rulesScreen, showPointer, withoutScreen, settingsScreen, showBelow, showUseful, Signs, sorryScreen, startScreen, touchButtons, waitsFor, type Begins, type Credit, type Elsewhere, type Full, type Options, type Row, type Screen, type Ways, Upright } from './ui';
import type { Health } from './view';

/** Real seconds in which no press counts, because it was meant for something else. After that only devices that were let alone for a moment (Devices.rest). */
const DEAF = { end: 0.8, lost: 0.6, join: 0.45 };
/** Seconds: whoever has just joined does not begin the fight yet, and to begin it the button is held */
const NEW = 1.5, HOLD = 0.6;
/** Seconds: a click on the button that begins counts only after its page has been there for a moment */
const SETTLES = 0.5;
/** Seconds until it is said that the picture is still being made */
const PREPARES = 3;
/** After somebody was lost it goes on in so many seconds */
const COUNT = 3;
/** Metres from the middle of a gladiator to the end of the arms */
const BODY = 0.7;
/** Seconds before a weapon is there its hatch begins to tremble */
const LIFTS = numbers.LIFT.before + numbers.LIFT.opens + numbers.LIFT.up;
/** Online the others do not wait for a device that nobody has touched for so many seconds */
const IDLE = 60;
/** The fight behind the menu */
const BEHIND = 6;

export interface FlowOptions {
  /** Signs go in here */
  place: HTMLElement;
  lobby: Lobby | null;
  /** Everybody on their own device: the fight comes from there. null: one screen. */
  line: Line | null;
  devices: Devices;
  parts: readonly Part[];
  spot: ((x: number, y: number, height?: number) => { x: number; y: number }) | null;
  /** The other way round, for the mouse */
  under: ((x: number, y: number, height?: number) => { x: number; y: number } | null) | null;
  seed: number | null;
  arena: string | null;
  /** How large the picture may be. null: nobody knows, then the arena is 16:9. */
  window: (() => { width: number; height: number } | null) | null;
  /** Tells the picture and the sound what was chosen. behind: the fight is only something to look at behind the menu. */
  tune(options: Options, behind: boolean): void;
  /** Tells the picture who sits at this device, online. null: everybody. */
  owns(check: ((person: string) => boolean) | null): void;
  /** Whoever made the music */
  credits: readonly Credit[];
  /** Opens the sounds or the figures of #lab */
  lab: ((what: 'sounds' | 'strike-spear' | 'speed') => void) | null;
  /** The picture has not come back for longer than any browser refuses it: loads the page again and goes on there. false: that was of no use. */
  anew(kept: Kept): boolean;
  /** Somebody has said that they are ready: a short sound */
  readied(): void;
  /** Held by tests */
  held: ReadonlyMap<string, Input>;
}
type State = 'menu' | 'fight' | 'end';
/** Not in the room any more, but one press may bring us back */
const isElsewhere = (state: LineState | undefined): state is Elsewhere => state === 'moved' || state === 'closed' || state === 'refused';
/** There is no use in staying: out of the room, and why */
const SORRY: Partial<Record<LineState, 'unknown' | 'crowded' | 'tries' | 'noRoom' | 'taken'>> = { unknown: 'unknown', crowded: 'crowded', tries: 'tries', full: 'noRoom', taken: 'taken' };

export class Flow {
  readonly game: Game;
  readonly roster: LobbyRoster | PageRoster;
  state: State = 'menu';
  readonly menu = new Menu();
  private readonly signs: Signs;
  private readonly fps = new Fps();
  private readonly news = new News();
  /** The page of somebody is open, or whether they want to leave. by: the device that opened it, the others leave it alone. null: a finger or the mouse. */
  private card: { screen: Screen; by: string | null } | null = null;
  /** The device whose press the menu is told now */
  private by: string | null = null;
  private arrived: string | null = null;
  /** The fight comes from a server: for a visit of the lobby, or for a room that was opened here */
  private line: Line | null;
  /** null: at one screen, or in the lobby */
  private table: RoomTable | null = null;
  /** Everybody in the room, as the server has said it last */
  private members: readonly Member[] = [];
  private readonly corner: HTMLElement;
  private readonly fingers: HTMLElement | null = null;
  /** The browser wants a key or the mouse for it, a controller is not enough */
  private readonly whole: FullScreen | null;
  private readonly upright: Upright;
  private readonly deeds = new Deeds();
  private readonly page: PageRoster | null;
  private readonly ways: Ways;
  /** Where the menu begins again after every change */
  private base: Screen | null = null;
  /** Of the device that was used last. Before that, of the first one who is here. */
  private kind: DeviceKind = 'keys';
  private used = false;
  /** The device that was used last */
  private hand: string | null = null;
  private deaf = 0;
  /** The page is on its way to the whole screen, and the fight begins after that */
  private filling = false;
  /** How long it was at the beginning */
  private deafFor = 1;
  /** Seconds in which only the fight does not begin */
  private joined = 0;
  /** By device: seconds until they may begin */
  private readonly fresh = new Map<string, number>();
  /** Who holds the button that begins the fight, and for how long. without: whom they go ahead without. */
  private holds: { device: string; time: number; without: readonly string[] } | null = null;
  /** Everybody on the first page, as it was drawn last, and what the room was told of this device */
  private chose = '';
  private said = '';
  /** Seconds since somebody has touched this device, and whether that was a finger */
  private untouched = 0;
  private finger = false;
  /** Whose phone says nothing */
  private readonly silent = new Set<string>();
  /** The device that wanted the pause: it chooses at once, all others only after they have rested */
  private paused: string | undefined;
  /** The pause has opened by itself, and closes by itself once everybody is back */
  private waits = false;
  /** Whether to go on without somebody */
  private moved: Screen | null = null;
  private question: Screen | null = null;
  /** Seconds until it goes on */
  private count = 0;
  /** Everybody of the match, also whoever has left */
  private readonly known = new Map<string, Person>();
  /** Whether anything is seen */
  private drawn: Health = 'fine';
  /** Seconds since then. Making the picture is only worth a word when it takes long. */
  private drawnFor = 0;
  private away = '';
  private told = '';
  private waited = '';
  /** What the lobby has heard last */
  private running: boolean | null = null;
  /** Online: the match had begun already when we came */
  private late = false;

  constructor(private readonly options: FlowOptions) {
    const { lobby, line, devices, place } = options;
    this.line = line;
    this.page = lobby ? null : new PageRoster((d) => devices.has(d));
    this.roster = this.page ?? (line ? new OnlineRoster(lobby!) : new LobbyRoster(lobby!, devices));
    if (this.roster instanceof LobbyRoster) this.roster.plays = (p) => this.state === 'fight' && !!this.game.match?.people.includes(p);
    this.signs = new Signs({
      winsOf: (p) => this.game.match?.wins[p] ?? 0,
      kindOf: (p) => { const d = this.roster.deviceOf(p); return d && this.state === 'fight' ? devices.kind(d) : null; },
      names: () => devices.names(),
      spot: options.spot ?? (() => null),
    });
    const aim = new Aim(options.under ?? (() => null));
    devices.aims = (pointer) => { const person = this.atKeyboard; return person ? aim.at(person.id, pointer) : null; };
    this.game = new Game({
      parts: [...options.parts, this.deeds, this.signs, aim],
      read: () => this.read(),
      shape: () => this.shape(),
      roundOver: (m, world) => this.roundOver(m, world),
      over: (m) => this.over(m),
    });
    this.whole = lobby ? null : new FullScreen(() => this.refresh());
    this.ways = {
      fight: () => { if (this.state === 'menu') this.tapBegin(); else this.fightWhole(); }, toMenu: () => this.toMenu(), goOn: () => this.goOn(), without: () => this.askWithout(),
      rules: () => this.above((redraw, close) => rulesScreen(ARENAS.map((a) => a.id), redraw, close)),
      settings: () => this.above((redraw, close) => settingsScreen({ redraw, close, credits: () => this.credits(), lab: options.lab, language: lobby ? null : () => this.otherLanguage(redraw), full: this.full(redraw), online: !!this.line })),
      home: () => this.above((_, close) => homeScreen(close)),
      how: () => this.above((_, close) => howScreen(this.kind, close)),
      leave: lobby ? () => lobby.leave() : null,
      join: (touch) => this.join(touch ? TOUCH : KEYBOARD),
      second: () => { this.page?.split(); this.changed(); },
      recolor: (p) => { if (this.isReady(p)) this.takeBack(p); else this.page?.recolor(p); this.changed(); },
      online: () => this.above((_, close) => onlineScreen({ open: () => this.enterRoom(''), join: () => this.askCode(), close })),
      invite: () => { const { table } = this; if (table && isCode(table.code)) this.above((_, close) => inviteScreen(table.code, linkTo(table.code), close)); },
      leaveRoom: () => this.leaveRoom(),
      person: (p) => this.personPage(p),
    };
    const { whole } = this;
    this.upright = new Upright(whole?.way === 'switch' ? () => { void whole.sideways(); } : null, this.ways.leave, () => this.turnedPhone());
    this.firstKind();
    this.corner = make('div.corner', {}, this.small('pause', t().ui.pause.title, () => { if (this.state === 'fight') this.pause(); }), lobby && this.small('leave', t().back, () => lobby.leave()));
    if (isTouch()) { document.body.classList.add('touch'); this.fingers = touchButtons(); }
    if (line) this.listen(line);
    addEventListener('pointerdown', (e) => { this.finger = e.pointerType === 'touch'; this.untouched = 0; if (this.table) this.line?.touched(); }, true);
    place.append(this.signs.element, this.signs.note, ...(this.fingers ? [this.fingers] : []), this.menu.element, this.corner, this.news.element, this.fps.element, this.upright.element);
    onOptions(() => this.tune());
    lobby?.on('group', () => this.changed());
    lobby?.on('pause', () => this.still());
    // Nothing is drawn then, so nobody else would say it
    document.addEventListener('visibilitychange', () => { if (this.table) this.lookReady(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'fight' && !this.line) this.pause(); });
  }

  /** Who is still choosing their figure, and whom to wait for */
  private get choosing(): readonly Person[] { return this.roster instanceof LobbyRoster ? this.roster.choosing() : []; }
  private get awaited(): readonly Person[] { return this.roster instanceof LobbyRoster ? this.roster.awaited() : []; }

  /** Everybody on the first page who chooses something there, in the order of their places. In the lobby names and colours come from there, and there is nothing to choose. */
  private choosers(): Chooser[] {
    const { page } = this;
    if (!page) return [];
    const mine = page.people().map(({ id }): Chooser => ({ id, ready: page.ready.has(id), here: !page.gone(id) }));
    if (!this.table) return mine;
    const all = this.members.flatMap((m): Chooser[] => { const own = mine.find((c) => c.id === m.id); return own || page.deviceOf(m.id) === null ? [own ?? { id: m.id, ready: !!m.ready, here: m.here && !m.gone }] : []; });
    return [...all, ...mine.filter((c) => !all.includes(c))];
  }
  /** Whom the first page waits for: whoever is not ready, or in the lobby still chooses their figure */
  private missing(): readonly Person[] {
    if (!this.page) return this.awaited;
    const ids = missingOf(this.choosers());
    return this.everybody().filter((p) => ids.includes(p.id));
  }
  /** They may begin without waiting. In the lobby it is whoever decides for all there, unless they are the one who still chooses. */
  private get leader(): string | null {
    if (this.page) return leaderOf(this.choosers());
    const people = this.roster.people(), host = this.options.lobby?.group.host;
    return (people.find((p) => p.id === host) ?? people[0])?.id ?? null;
  }
  /** Whose directions go through the menu of this device */
  private get steers(): string | null { const { page } = this, people = this.sitting(); return (people.find((p) => !page?.gone(p.id)) ?? people[0])?.id ?? null; }
  /** Who plays at this device */
  private sitting(): Person[] { return this.roster.people().filter((p) => this.roster.deviceOf(p.id) !== null); }
  /** Whoever leads is here and ready */
  private get leads(): boolean { const { leader } = this; return !!leader && this.isReady(leader) && this.roster.deviceOf(leader) !== null; }
  /** With one person alone there is nothing to say. In the lobby whoever stands there has chosen already. */
  private isReady(id: string): boolean { return !this.page || this.page.ready.has(id) || this.choosers().length < 2; }
  private setReady(id: string): void {
    const { page } = this;
    if (!page || page.ready.has(id) || this.choosers().length < 2) return;
    page.ready.add(id);
    this.options.readied();
    this.lookReady();
  }
  /** false: there was nothing to take back */
  private takeBack(id: string): boolean {
    if (!this.page?.ready.delete(id)) return false;
    this.lookReady();
    return true;
  }
  /** Every picture, and after every change: draws anew who is ready, and tells it the room */
  private lookReady(): void {
    const { page, state } = this;
    if (!page || state !== 'menu') return;
    page.idle = document.hidden || this.untouched > IDLE;
    const all = this.choosers(), now = JSON.stringify(all), own = JSON.stringify(all.filter((c) => page.deviceOf(c.id) !== null));
    if (all.length < 2) page.ready.clear();
    if (this.table && own !== this.said) { this.said = own; this.line?.hello(); }
    if (now !== this.chose) this.refresh();
  }
  /** What the button that begins does for whoever holds this device */
  private beginsNow(): Begins {
    const missing = this.missing(), { roster } = this, mine = this.sitting(), me = (this.kind === 'touch' && roster.personOf(TOUCH)) || (mine.length === 1 ? mine[0]!.id : null);
    if (!missing.length) return 'go';
    if (me && !this.isReady(me)) return 'ready';
    return this.leads ? 'anyway' : 'waits';
  }
  /** A finger or the mouse on the button that begins. It is the one of whoever plays with it, and of whoever is alone at this device. */
  private tapBegin(): void {
    const { roster, leader } = this, mine = this.sitting(), me = roster.personOf(this.finger ? TOUCH : KEYBOARD) ?? (mine.length === 1 ? mine[0]!.id : null);
    if (!this.missing().length) { this.fightWhole(); return; }
    if (me && !this.isReady(me)) { if (this.joined <= 0) this.setReady(me); return; }
    if (leader && (me ?? leader) === leader && this.leads) this.fightWhole();
  }
  /** What a device says on the first page, where everybody has a card of their own. false: it is for the menu. */
  private atCards({ device, what, side }: Command): boolean {
    const { page, menu, roster, steers } = this, escapes = device === KEYBOARD && what === 'pause';
    if (!roster.people().length) return false;
    // In the lobby nobody has anything to choose, so the menu is for everybody
    if (!page) {
      if (what !== 'ok' || menu.at !== 'fight') return false;
      this.confirm(roster.personOf(device), device);
      return true;
    }
    const person = (side && page.keyboards === 2 ? page.personOf(side) : null) ?? roster.personOf(device), own = person !== null && person === steers;
    // Two at one keyboard both go through the menu with it
    const steering = own || (device === KEYBOARD && !!steers && roster.deviceOf(steers)?.startsWith(KEYBOARD) === true), card = !steering || menu.at === 'fight';
    if (!person) return true;
    if (isWay(what)) {
      if (what === 'up' || what === 'down') return !steering;
      if (card && !page.ready.has(person)) { page.recolor(person, what === 'left' ? -1 : 1); this.changed(); }
      return card;
    }
    if (what === 'ok') {
      if (card) this.confirm(person, device);
      return card || menu.young;
    }
    if (menu.young) return true;
    this.by = device;
    if (what === 'person') this.ways.person(person);
    if (what === 'back' || escapes) this.goBack(person, device);
    this.by = null;
    return true;
  }
  /** Ready first. Whoever was the last one just holds on, and whoever leads presses once more if somebody is missing. */
  private confirm(person: string | null, device: string): void {
    const again = person !== null && this.isReady(person);
    if (person) this.setReady(person);
    const missing = this.missing();
    if (!missing.length || (again && person === this.leader)) this.holds = { device, time: 0, without: missing.map((p) => p.id) };
  }
  /** Takes "ready" back, and only from there leads out. At one keyboard the one who was the last to come. */
  private goBack(person: string, device: string): void {
    const { page } = this, last = device === KEYBOARD ? page!.lastAtKeys() ?? person : person;
    if (this.takeBack(last) || this.takeBack(person)) return;
    this.askLeave(last);
  }

  /** All at one screen fight in an arena that fills it. As soon as somebody has a page of their own it is the same for everybody. */
  private shape(): number {
    const size = this.line ? null : this.options.window?.();
    if (!size) return shapeOf(0, 0);
    const { width, height } = size;
    // A phone that is held upright now will lie on its side before anybody fights
    return this.upright.on ? shapeOf(height, width) : shapeOf(width, height);
  }
  /** Two at one keyboard have no hand left for a mouse */
  private get atKeyboard(): Person | undefined { return this.roster.people().find((p) => this.roster.deviceOf(p.id) === KEYBOARD); }

  /** For every picture */
  picture(seconds: number): void {
    this.fps.tick(seconds);
    this.news.pass(seconds);
    if (this.roster instanceof LobbyRoster) this.roster.pass(seconds);
    this.deaf -= seconds;
    this.joined -= seconds;
    this.menu.pass(seconds);
    this.menu.waits(this.deaf > 0, Math.min(1, Math.max(0, 1 - this.deaf / this.deafFor)));
    const { menu } = this, fights = !menu.open;
    for (const command of this.options.devices.commands(seconds)) {
      // What others press in the picture in which the pause opens belongs to the fight. Whoever wanted it may be quicker than the pictures.
      if (fights && menu.open && command.device !== this.paused) continue;
      // Nobody sees what they would choose
      if (!this.upright.on) this.command(command);
    }
    this.untouched = this.options.devices.touched ? 0 : this.untouched + seconds;
    if (this.options.devices.touched) { menu.pressed(); if (this.table) this.line?.touched(); }
    this.holdOn(seconds);
    this.look();
    this.countDown(seconds);
    const { line } = this;
    line?.pass(seconds, () => this.game.sample());
    this.game.picture(seconds);
    this.lookElsewhere();
    this.lookRoom();
    this.lookReady();
    this.drawnFor += seconds;
    this.tellWaiting();
    this.tellPlaying();
    this.seeThrough();
    this.point();
  }
  /** The mouse belongs to whoever is at the keyboard, as long as they fight */
  private point(): void {
    const person = this.state === 'fight' && !this.menu.open && !this.options.lobby?.paused ? this.atKeyboard : undefined;
    showPointer(this.options.devices.pointing(!!person) ? person!.color : null);
  }
  /** Nobody is hidden by a button for the fingers */
  private seeThrough(): void {
    const { fingers, game: { world }, options: { spot } } = this;
    if (!fingers || fingers.hidden || !world || !spot) return;
    // Whoever fights, a weapon that can be taken, and one that is about to come
    const lies = [...world.things.filter((o) => o.mode === 'ground' && o.kind !== 'stone'), ...world.boxes.filter((o) => o.opensIn < LIFTS)];
    const all = [...world.fighters.filter((f) => f.state !== 'dead').map((f) => spot(f.x, f.y, 1)), ...lies.map((o) => spot(o.x, o.y))], [a, b] = [spot(0, 0, 1), spot(BODY, 0, 1)];
    showBelow(fingers, all, Math.abs((b?.x ?? 0) - (a?.x ?? 0)));
    const f = world.fighters.find((o) => o.person === this.roster.personOf(TOUCH));
    showUseful(fingers, !!f && somethingNear(world, f), !!f && (f.state === 'pin' || somebodyDown(world, f)));
  }

  /** With a finger or the mouse, which may also ask for the whole screen. The arena is made for the window, so the fight waits until that is there. */
  private fightWhole(): void {
    const { whole, state } = this, may = this.mayFight(), without = this.missing().map((p) => p.id);
    const settled = whole?.begin();
    if (!settled) { this.fight(); return; }
    if (!may || this.filling) return;
    this.filling = true;
    void settled.then(() => {
      this.filling = false;
      // Unless somebody has gone somewhere else meanwhile. The menu itself is drawn anew when the window changes.
      if (this.state !== state || this.menu.top !== this.base) return;
      if (state === 'menu' ? this.missing().every((p) => without.includes(p.id)) : !this.awaited.length) this.fight(true);
    });
  }
  private mayFight(): boolean { return Math.max(this.deaf, this.joined) <= 0 && !!this.roster.people().length && (this.state === 'menu' || !this.awaited.length); }
  fight(now = false): void {
    if (!this.roster.people().length || (!now && !this.mayFight())) return;
    const all = !!this.table && this.state === 'menu' && !this.missing().length;
    for (const p of this.roster.missing()) this.roster.without(p.id);
    if (!this.roster.people().length) return;
    const { line, options: { arena, seed } } = this, on = ARENAS.map((a) => a.id).filter((id) => (arena ? id === arena : !options.without.includes(id)));
    const goal = { ...options.goal }, arenas = on.length ? on : ARENAS.map((a) => a.id);
    // Online it begins for all at the same time, once the server says so
    if (line) { line.go({ goal, arenas, fill: options.fill, grade: options.grade, ...(all && { all }) }); return; }
    this.enter();
    this.game.start({ goal, arenas, seed: seed ?? Date.now() }, this.fighters(), options.grade);
    this.look();
  }
  /** From the menu into the fight */
  private enter(): void {
    this.state = 'fight';
    this.page?.ready.clear();
    this.deeds.clear();
    this.known.clear();
    this.close();
    this.signs.element.hidden = false;
  }
  /** After every tick of the server: does a match go on without us, or is there none any more? */
  private follow(): void {
    const { client } = this.line!, { match } = client.sure;
    if (match && !match.winner && (this.state !== 'fight' || !this.game.online)) {
      this.late = match.round > 0;
      this.enter();
      this.game.watch(client);
    }
    if (!match && this.state === 'fight' && this.game.online) this.toMenu();
  }
  private listen(line: Line): void {
    line.client.turned = () => { if (this.line === line) { this.follow(); this.game.turned(); } };
  }
  /** A room without a lobby, with everybody who has joined here. code: '' for a new one. */
  enterRoom(code: string): void {
    const { page } = this;
    if (!page || (code && code === this.table?.code)) return;
    if (this.table) this.leaveRoom();
    if (this.state !== 'menu') this.toMenu();
    this.table = new RoomTable(page, code, () => this.refresh());
    this.line = new Line(this.table, options.direct);
    this.listen(this.line);
    this.options.owns((p) => page.deviceOf(p) !== null);
    this.open(this.startScreen());
  }
  leaveRoom(): void {
    if (!this.table) return;
    this.line?.close();
    this.table.leave();
    Object.assign(this, { table: null, line: null, members: [], card: null, moved: null });
    this.options.owns(null);
    this.toMenu();
  }
  private askCode(): void {
    this.above((_, close) => codeScreen(this.kind, { read: readCode, letters: CODE_ALPHABET, length: CODE_LENGTH, join: (code) => this.enterRoom(code), close }));
  }
  /** Every picture: who has come into the room, and is it still there? */
  private lookRoom(): void {
    const { table, line, page } = this;
    if (!table || !line || !page) return;
    const sorry = SORRY[line.state];
    if (sorry) {
      this.leaveRoom();
      this.above((_, close) => sorryScreen(t().ui.online[sorry], close));
      return;
    }
    const { members } = line.client, before = this.members, mine = (id: string): boolean => page.deviceOf(id) !== null;
    if (members === before) return;
    this.members = members;
    page.others = members.filter((m) => !mine(m.id)).map(({ id, name, color }) => ({ id, name, color, bot: false }));
    // Somebody else may have had this colour first. Otherwise ours is newer than what the room has said.
    const taken = (id: string): boolean => { const own = page.people().find((p) => p.id === id)?.color.toLowerCase(); return members.some((m) => m.id !== id && m.color.toLowerCase() === own); };
    for (const { id, color } of members) if (taken(id)) page.repaint(id, color);
    const ours = members.findIndex((m) => mine(m.id));
    if (page.yields(members.slice(0, Math.max(0, ours)).filter((m) => !mine(m.id)))) line.hello();
    const news = (list: readonly Member[], than: readonly Member[], text: string): void => { for (const m of list) if (!mine(m.id) && !than.some((o) => o.id === m.id)) this.news.say(fill(text, { name: m.name }), { id: m.id, name: m.name, color: m.color, bot: false }); };
    if (before.length) { news(before, members, t().ui.start.left); news(members, before, t().ui.start.joined); }
    this.refresh();
  }
  /** Whoever comes back finds what they had, and is not ready */
  toMenu(): void {
    this.state = 'menu';
    this.page?.ready.clear();
    this.chose = this.said = '';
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
  /** Only bots, with signs and without a menu, for looking at them. */
  watch(people: number): void {
    this.state = 'fight';
    this.close();
    this.signs.element.hidden = false;
    this.behind(people);
  }
  /** Upright the fight at one device waits. On its side again everything is where it was. */
  private turnedPhone(): void { if (!this.upright.on && this.state === 'fight' && !this.menu.open && !this.game.online) this.soon(); else this.still(); }
  /** The graphics device was lost, or is there again. At one screen the fight waits for it, online it goes on. */
  drawing(now: Health): void {
    this.drawn = now;
    this.drawnFor = 0;
    if (now === 'failed' && this.options.anew(this.keep())) return;
    // A round that has not begun yet begins at once
    if (now === 'fine' && this.state === 'fight' && !this.menu.open && !this.game.online && (this.game.world?.step ?? 0) > 1) this.soon(); else this.still();
  }
  /** What another page needs to go on here */
  private keep(): Kept {
    const { game, state, deeds, roster, known } = this, { match, world, online } = game, here = state !== 'menu' && !online && !!match;
    // Whoever has won the round has won it, also in the middle of the last kill
    if (here && world?.phase === 'over' && !game.counted && !match.winner) { deeds.counted(world); endRound(match, world); }
    for (const p of game.people) known.set(p.id, p);
    return { roster: roster.keep(), match: here ? match : null, people: game.people.slice(), known: [...known.values()], deeds: deeds.keep(), told: state === 'end' };
  }
  /** Goes on with what the page before this one has kept: the same people and points, and the round from its beginning */
  resume({ roster, match, people, known, deeds, told }: Kept): void {
    this.roster.back(roster);
    if (!match) { this.toMenu(); return; }
    this.enter();
    this.deeds.back(deeds);
    for (const p of known) this.known.set(p.id, p);
    if (match.winner) { this.behind(); this.finish(match, told); return; }
    this.game.start(match.options, people, options.grade, match);
    this.soon();
    this.look();
  }
  /** by: the device of whoever wanted it */
  pause(by?: string): void {
    if (this.state !== 'fight' || this.menu.open) return;
    this.open(this.pauseScreen());
    // With two at one keyboard one of them still fights
    this.paused = by === KEYBOARD && (this.page?.keyboards ?? 1) > 1 ? undefined : by;
    this.guard(0, this.paused);
  }
  /** The first page. It begins while others may still change something: only that is held. Another fight after the end is a press. */
  private get begins(): boolean { const { menu, state } = this; return menu.open && menu.top === this.base && state === 'menu'; }
  /** To begin takes a moment, and shows how long still */
  private holdOn(seconds: number): void {
    for (const [device, left] of this.fresh) if (left > seconds) this.fresh.set(device, left - seconds); else this.fresh.delete(device);
    const { holds, menu } = this;
    if (!holds) return;
    // Somebody has taken it back, or has just come
    const news = this.begins && this.missing().some((p) => !holds.without.includes(p.id));
    if (!this.begins || news || !this.options.devices.saysYes(holds.device)) { this.holds = null; menu.ring(0); return; }
    if (!this.fresh.has(holds.device)) holds.time += seconds;
    menu.ring(Math.min(1, holds.time / HOLD));
    if (holds.time < HOLD) return;
    this.holds = null;
    this.fight(true);
  }
  /** This menu has opened in the middle of a fight, where everybody presses something */
  private guard(seconds: number, besides?: string): void {
    this.deaf = seconds;
    this.deafFor = seconds || 1;
    this.options.devices.rest(besides);
  }
  private askWithout(): void {
    const no = (): void => { this.question = null; this.menu.pop(); this.refresh(); };
    const question = withoutScreen(this.roster.missing(), () => this.goWithout(), no);
    this.question = question;
    this.menu.push(question);
  }
  /** Nobody waits for somebody who is gone. When their device is back they are in the next round. */
  private goWithout(): void {
    for (const p of this.roster.missing()) this.roster.without(p.id);
    this.close();
    this.changed();
    this.soon();
  }
  /** Not at once: everybody has to find their gladiator again */
  private soon(): void {
    if (this.state !== 'fight') return;
    this.count = COUNT;
    this.still();
  }
  private countDown(seconds: number): void {
    if (this.count <= 0 || this.options.lobby?.paused || this.drawn !== 'fine') return;
    // The first picture after a pause can take long, and nobody has seen a number in it
    this.count -= Math.min(seconds, 0.25);
    // What is held now counts from the beginning, what was only tapped does not
    this.read();
    this.signs.say(this.count > 0 ? String(Math.ceil(this.count)) : '', 1);
    if (this.count <= 0) this.still();
  }
  private goOn(): void {
    this.close();
    if (this.line) return;
    this.changed();
  }
  join(device: string): void {
    const { page } = this;
    if (!page) return;
    if (!page.join(device, this.state === 'fight' ? this.game.inRound : [])) { this.news.say(t().ui.start.crowded); return; }
    const person = page.people().find((p) => p.id === page.personOf(device));
    // On the first page the place says it
    if (person && !(this.state === 'menu' && this.menu.top === this.base)) this.news.say(fill(t().ui.start.joined, { name: person.name }), person);
    this.arrived = person?.id ?? null;
    this.fresh.set(device, NEW);
    // The same finger again would begin the fight
    if (this.state === 'menu') this.joined = DEAF.join;
    Object.assign(this, { kind: this.options.devices.kind(device), hand: device });
    this.changed();
    this.arrived = null;
  }
  private leave(id: string): void {
    const person = this.page?.people().find((p) => p.id === id);
    if (!person) return;
    this.page!.leave(id);
    this.news.say(fill(t().ui.start.left, { name: person.name }), person);
    this.changed();
  }
  /** by: the device of this person, nobody else answers for them */
  private askLeave(id: string): void {
    const { page, menu } = this, person = page?.people().find((p) => p.id === id);
    if (!person || menu.has(this.card?.screen ?? null)) return;
    const close = (): void => { if (this.card) menu.remove(this.card.screen); this.card = null; this.refresh(); };
    const screen = leaveScreen({ ...person }, () => { close(); this.leave(id); }, close);
    this.card = { screen, by: this.by };
    menu.push(screen);
  }
  private personPage(id: string): void {
    const { page, menu } = this, person = page?.people().find((p) => p.id === id), device = person && page!.deviceOf(id);
    if (!page || !person || !device || menu.has(this.card?.screen ?? null)) return;
    this.takeBack(id);
    const before = person.color, close = (): void => { if (this.card) menu.remove(this.card.screen); this.card = null; this.refresh(); };
    const screen = personScreen({ ...person }, this.options.devices.kind(device), {
      recolor: () => { page.recolor(id); this.changed(); return person.color; },
      random: (now) => page.nextName(now),
      done: (name) => { if (name) page.rename(id, name); if (!name && person.color !== before) page.paint(id, before); close(); this.changed(); },
      out: () => { close(); this.leave(id); },
    });
    this.card = { screen, by: this.by };
    menu.push(screen);
  }
  /** Whether a press on this device, on which nobody plays yet, means that somebody wants to. Above the first page the keyboard works the menu. */
  private joins(device: string, what: Command['what']): boolean {
    const { page, menu, state } = this;
    if (!page || page.personOf(device) || isWay(what)) return false;
    return device === KEYBOARD ? what === 'ok' && (state !== 'menu' || menu.top === this.base) : true;
  }

  private firstKind(): void {
    const first = this.roster.people().map((p) => this.roster.deviceOf(p.id)).find((d) => d !== null);
    if (first && !this.used) this.kind = this.options.devices.kind(first);
  }
  private command(command: Command): void {
    const { device, what, busy } = command;
    if (this.options.lobby?.paused) return;
    const { menu, page } = this, kind = this.options.devices.kind(device), other = kind !== this.kind;
    const changes = this.hand !== device && !!page?.ready.size;
    Object.assign(this, { kind, used: true, hand: device });
    // Escape pauses the fight, and in a menu it goes back
    const escapes = device === KEYBOARD && what === 'pause';
    // The signs on the buttons are those of the device in the hand
    if (other || changes) this.refresh();
    if (this.joins(device, what)) { this.join(device); return; }
    if (!menu.open) { if (what === 'pause') this.pause(device); return; }
    if (busy || this.deaf > 0) return;
    // Everybody types their own name. Unless whoever began it has lost their controller.
    if (this.card?.by && menu.has(this.card.screen) && this.card.by !== device && this.options.devices.has(this.card.by)) return;
    if (this.begins && this.atCards(command)) return;
    // Whoever only looks around breaks nothing
    if (menu.young && !isWay(what)) return;
    this.by = device;
    if (escapes) menu.quit(); else menu.command(what);
    this.by = null;
  }

  /** What everybody does. Nobody here: their fighter stands still. */
  private read(): ReadonlyMap<string, Input> {
    const out = new Map<string, Input>();
    // Online the fight goes on behind a menu, but nobody can do anything then
    if (this.state === 'fight' && !this.menu.open && !this.options.lobby?.paused) for (const { id } of this.roster.people()) {
      const device = this.roster.deviceOf(id);
      if (device) out.set(id, this.options.devices.read(device));
    }
    for (const [id, input] of this.options.held) out.set(id, input);
    return out;
  }

  /** Also those at other devices. In the lobby they are all in the group. */
  private everybody(): Person[] { return [...this.roster.people(), ...(this.page?.others ?? [])]; }
  /** People, and bots in the free places. Alone nobody can fight. */
  private fighters(besides: readonly Person[] = []): Person[] {
    const people = [...this.everybody(), ...besides].map((p) => ({ ...p })), many = Math.min(MOST, Math.max(options.fill, 2));
    return withBots(people, Math.max(0, many - people.length));
  }
  /** Somebody has come or left, or is called something else */
  private changed(): void {
    this.firstKind();
    if (this.line) { if (this.table) this.line.hello(); this.refresh(); return; }
    if (this.state === 'fight' && !this.roster.people().length && this.roster.missing().length === 0) { this.toMenu(); return; }
    if (this.state === 'fight' && this.game.match) {
      const next = this.fighters();
      if (next.map((p) => p.id).join() !== this.game.match.people.join()) this.game.change(next);
    }
    this.refresh();
  }
  /** Every picture: is there a fight to lose? Without one the lobby goes back without asking. It only hears what has changed. */
  private tellPlaying(): void {
    const { lobby } = this.options, now = this.state === 'fight';
    if (!lobby || now === this.running) return;
    this.running = now;
    lobby.playing(now);
  }
  /** Every picture: a phone is silent, and the pause comes in a second. Once, until it has talked again. */
  private protect(): void {
    for (const { id } of this.state === 'fight' ? this.roster.people() : []) {
      const device = this.roster.deviceOf(id), still = !!device && this.options.devices.still(device);
      if (still && !this.silent.has(id)) this.game.shelter(id);
      if (still) { this.silent.add(id); continue; }
      if (device && !this.options.devices.gone(device)) this.silent.delete(id);
    }
  }
  /** Every picture: is the controller of somebody gone? */
  private look(): void {
    if (this.roster instanceof LobbyRoster && this.roster.returns()) this.changed();
    this.protect();
    const missing = this.roster.missing(), now = missing.map((p) => p.id).join();
    if (now === this.away) return;
    const more = missing.some((p) => !this.away.split(',').includes(p.id));
    this.away = now;
    if (this.question) { this.question = null; this.menu.pop(); }
    if (this.state === 'fight' && more && !this.menu.open) {
      this.pause();
      this.waits = true;
      this.guard(DEAF.lost);
      return;
    }
    if (this.state === 'fight' && this.waits && !missing.length && this.menu.top === this.base) { this.close(); this.soon(); return; }
    this.refresh();
  }
  /** Every picture: do the same people play on another page now, or is the room not there for us? This one stands still until they want it back. */
  private lookElsewhere(): void {
    const { menu, line } = this, state = line?.state;
    if (line && isElsewhere(state)) {
      if (menu.has(this.moved)) return;
      menu.push(this.moved = movedScreen(state, () => line.again(), this.ways, !!this.table));
      return;
    }
    if (!this.moved) return;
    menu.remove(this.moved);
    this.moved = null;
    // The press that has brought us back is not for the fight that goes on
    if (!menu.open) this.options.devices.hush();
    this.still();
  }
  /** Every picture: who is waited for, and who waits */
  private tellWaiting(): void {
    const awaited = this.awaited.length ? waitsFor(this.awaited) : '';
    if (awaited !== this.waited) { this.waited = awaited; this.refresh(); }
    const { game, line } = this, words = t().ui.online, fights = this.state === 'fight';
    const next = !fights ? [] : game.people.filter((p) => !p.bot && !game.world?.fighters.some((f) => f.person === p.id)).map((person) => ({ person, text: t().ui.round.next }));
    const gone = !fights || !line ? [] : game.people.filter((p) => !p.bot && !line.client.members.some((m) => m.id === p.id && m.here)).map((person) => ({ person, text: words.away }));
    const news = [...gone, ...next.filter((n) => !gone.some((g) => g.person.id === n.person.id))], state = line?.state ?? 'fine', { drawn } = this, now = JSON.stringify([news, state, drawn, this.drawnFor < PREPARES, this.state, awaited, document.documentElement.lang]);
    if (now === this.told) return;
    this.told = now;
    this.signs.wait(news);
    // On the start screen the button says it
    const others = this.state === 'end' ? awaited : '', picture = drawn === 'fine' || (drawn === 'makes' && this.drawnFor < PREPARES) ? others : this.noPicture(drawn);
    this.signs.tell(state === 'fine' || isElsewhere(state) ? picture : words[state]);
  }
  /** Nobody can do anything about it, so it says that it comes by itself, and what happens to the fight meanwhile */
  private noPicture(drawn: Exclude<Health, 'fine'>): string {
    const { picture } = t().ui, says = picture[drawn];
    if (drawn === 'lost' || this.state !== 'fight') return says;
    return `${says} ${this.game.online ? picture.goesOn : picture.stands}`;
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
  private open(screen: Screen): void { this.reset(); this.joined = Math.max(this.joined, SETTLES); this.base = screen; this.menu.show(screen); this.still(); }
  private reset(): void { this.waits = false; this.question = null; if (this.count > 0) this.signs.say('', 0); this.count = 0; }
  private close(): void { this.reset(); this.base = null; this.menu.show(null); this.options.devices.hush(); this.still(); }
  private still(): void {
    this.corner.hidden = this.menu.open;
    if (this.fingers) this.fingers.hidden = this.menu.open || this.roster.personOf(TOUCH) === null;
    this.tune();
    this.game.paused = !!this.options.lobby?.paused || (this.state === 'fight' && (this.menu.open || this.count > 0 || this.drawn !== 'fine' || this.upright.on) && !this.game.online);
  }

  private tune(): void { this.fps.on = options.fps; this.line?.allowDirect(options.direct); this.options.tune(options, this.state === 'menu'); }

  /** A menu above the one that is open, drawn anew whenever something is chosen in it */
  private above(draw: (redraw: () => void, close: () => void) => Screen): void {
    let screen: Screen;
    const close = (): void => { this.menu.pop(); this.refresh(); };
    const redraw = (): void => { const next = draw(redraw, close); this.menu.replace(screen, next); screen = next; };
    screen = draw(redraw, close);
    this.menu.push(screen);
  }
  private credits(): void {
    const font: Credit = { title: t().ui.settings.font, author: 'The Cinzel Project Authors', licence: 'SIL Open Font License 1.1', licenceUrl: 'https://openfontlicense.org', url: 'https://github.com/NDISCOVER/Cinzel', changed: false };
    this.above((_, close) => creditsScreen([...this.options.credits, font], close));
  }
  private otherLanguage(redraw: () => void): void {
    const language = document.documentElement.lang === 'de' ? 'en' : 'de';
    setLanguage(language);
    choose({ language });
    redraw();
  }
  private full(redraw: () => void): Full | null {
    const { whole } = this;
    return whole?.way === 'switch' ? { on: whole.on, forbidden: whole.refused, toggle: () => { void whole.toggle().finally(redraw); } } : null;
  }

  /** What everybody holds, in words. Controllers are counted as soon as there are two. */
  private holdings(): ReadonlyMap<string, string> {
    const { page } = this, words = t().ui.start.holds, out = new Map<string, string>();
    if (!page) return out;
    for (const { id } of page.others) out.set(id, this.members.some((m) => m.id === id && m.here) ? t().ui.rooms.elsewhere : t().ui.online.away);
    const all = page.people().map((p) => ({ id: p.id, device: page.deviceOf(p.id)! })), pads = all.filter((p) => p.device.startsWith('pad-'));
    for (const { id, device } of all) out.set(id, device.startsWith('pad-') ? `${words['pad']!}${pads.length > 1 ? ` ${pads.findIndex((p) => p.id === id) + 1}` : ''}` : words[device] ?? '');
    return out;
  }
  private startScreen(): Screen {
    const people = this.everybody(), { page, choosing, table, kind, roster } = this, last = kind === 'touch' ? TOUCH : this.hand;
    const ready = new Set(people.length > 1 ? this.choosers().filter((c) => c.ready).map((c) => c.id) : []), me = last && roster.personOf(last);
    this.chose = JSON.stringify(this.choosers());
    return startScreen({ people, choosing, awaited: this.missing(), begins: this.beginsNow(), ready, undo: !!me && ready.has(me), leads: page && this.steers, bots: people.length ? this.fighters(choosing).slice(people.length + choosing.length) : [], fixed: this.roster.fixed, holds: this.holdings(), mine: (p) => !page || page.deviceOf(p) !== null, room: table && { code: table.code }, arrived: this.arrived, keys: !!page?.keyboards, second: page?.keyboards === 1 && people.length < MOST && !isTouch(), most: MOST, kind: this.kind, full: this.full(() => this.refresh()), home: this.whole?.way === 'home', changed: () => this.refresh() }, this.ways);
  }
  private pauseScreen(): Screen { return pauseScreen(this.roster.missing(), this.kind, this.line ? { ...this.ways, toMenu: () => this.line!.client.stop() } : this.ways, !!this.table); }

  private rows(match: Match): Row[] {
    for (const p of this.game.people) this.known.set(p.id, p);
    return this.listed(match);
  }
  private listed(match: Match): Row[] {
    return match.people.map((id) => ({ person: this.known.get(id)!, wins: match.wins[id] ?? 0 })).filter((r) => r.person);
  }
  private roundOver(match: Match, world: World): void {
    const winner = world.fighters[world.winner]?.person;
    this.deeds.counted(world);
    if (this.state === 'fight' && !match.winner) this.signs.tally(this.rows(match).find((r) => r.person.id === winner)?.person ?? null, this.rows(match));
  }
  private over(match: Match): void {
    if (this.state !== 'fight') return;
    this.rows(match);
    this.finish(match, false);
  }
  private finish(match: Match, told: boolean): void {
    this.state = 'end';
    this.signs.element.hidden = true;
    this.guard(DEAF.end);
    const rows = this.listed(match).sort((a, b) => b.wins - a.wins);
    this.open(endScreen({ winner: this.known.get(match.winner!) ?? null, rows, deeds: this.deeds.lines(), kind: this.kind }, this.ways));
    if (!told) this.tell(match);
  }
  /** Only people count in the lobby, bots are nobody */
  private tell(match: Match): void {
    const { lobby } = this.options;
    if (!lobby) return;
    const people = match.people.filter((id) => !this.known.get(id)?.bot), winner = people.includes(match.winner!) ? match.winner : null;
    const own = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    // Online every device tells it, and the first one counts. Whoever has not seen all rounds does not know all points, so they come last.
    const id = this.game.online ? `online-${match.options.seed}` : own(), result = { match: id, together: false, rounds: match.round, points: this.deeds.pointsOf(people, winner), winners: winner ? [winner] : [] };
    if (this.game.online && this.late) setTimeout(() => lobby.result(result), 3000); else lobby.result(result);
  }
  private small(name: string, label: string, onclick: () => void): HTMLButtonElement {
    const e = make('button', { type: 'button', tabIndex: -1, onclick }, icon(name));
    e.setAttribute('aria-label', label);
    e.title = label;
    e.classList.add(`to-${name}`);
    return e;
  }
}
