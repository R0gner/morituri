/**
 * Saying what one thinks of a sound while the fight goes on: a thumb up or down with one press, talking for as long as a button is held, or a line of
 * text. Each says itself what it is about. Without somebody who listens (listener.ts) only the thumbs are there, and they stay in this browser.
 */
import { t } from '../i18n';
import type { Spare } from '../input';
import { fill, icon, make, scan } from '../ui';
import { HeardLog, isPlace, type Heard } from './heard';
import { GAME } from './listener';
import type { List } from './list';
import type { Place } from './marks';
import { newId, understood, when, type About, type Note, type Post, type State } from './post';
import { Microphone } from './voice';

/** Seconds: the choice closes by itself, a recording ends by itself, and less than that is no recording. How long a few words are read, and more of them. */
const CLOSES = 3, LONGEST = 60, SHORTEST = 0.4, SHORT = 2.5, LONG = 7;
/** So long nothing at all comes from the microphone until it is said, and so long somebody has to wait until it is said why */
const DEAD = 1.2, ASKS = 0.4;
/** Milliseconds */
const SETTLES = 1500;

type Mode = 'none' | 'ask' | 'opens' | 'talk' | 'write' | 'apart' | 'scan';
export type By = 'pad' | 'keys' | 'fingers';
/** What was going on when somebody began to say something */
type Moment = Omit<About, 'sound' | 'before'>;
interface Subject { heard: Heard | null; place: Place; take: string }

export interface NotesDoing {
  list: List;
  log: HeardLog;
  /** null: nobody listens */
  post: Post | null;
  moment(): Moment;
  /** The game is not recorded with the voice */
  quiet(on: boolean): void;
  by(): By;
}

export class Notes {
  /** The choice, the recording, or the field */
  readonly panel = make('div.opinion', { hidden: true });
  /** Whether it has arrived, for a moment */
  readonly status = make('p.opinion-state', { hidden: true });
  private mode: Mode = 'none';
  private readonly microphone = new Microphone();
  private subjects: Subject[] = [];
  private at = 0;
  private moment: Moment | null = null;
  /** Seconds in this mode, and until the words at the edge go away. 0: they stay. */
  private since = 0;
  private left = 0;
  private dead = 0;
  private bar: HTMLElement | null = null;
  private hint: HTMLElement | null = null;
  private field: HTMLInputElement | null = null;
  private settles: { of: string; timer: ReturnType<typeof setTimeout>; send(): void } | null = null;
  /** The last recording is not written yet */
  private ending = false;
  private state: State = { waiting: 0, trouble: null, arrived: false };

  constructor(private readonly does: NotesDoing) { this.status.setAttribute('role', 'status'); this.panel.setAttribute('role', 'group'); }
  get elements(): HTMLElement[] { return [this.panel, this.status]; }

  /** What the devices have to know, see Waits */
  get answers(): boolean { return this.mode === 'ask'; }
  get drops(): boolean { return this.mode === 'talk' || this.mode === 'opens' || this.mode === 'write' || this.mode === 'scan'; }
  /** Somebody writes: then nobody fights */
  get writing(): boolean { return this.mode === 'write'; }
  get open(): boolean { return this.mode !== 'none' && this.mode !== 'apart'; }

  /** A press of a controller. true: it was for this and not for the list. */
  press(what: Spare): boolean {
    switch (what) {
      case 'ask': this.ask(); return true;
      case 'hold': void this.talk(); return true;
      case 'done': this.done(); return true;
      case 'drop': this.drop(); return true;
      default:
    }
    if (this.mode === 'write') { if (what === 'mark') this.sendText(); return true; }
    if (this.mode !== 'ask') return false;
    switch (what) {
      case 'up': case 'down': this.rate(what); return true;
      case 'left': case 'right': this.other(what === 'left' ? -1 : 1); return true;
      default: this.close(); return false;
    }
  }
  pass(seconds: number): void {
    this.since += seconds;
    if (this.left > 0 && (this.left -= seconds) <= 0) this.tellState();
    switch (this.mode) {
      case 'ask': if (this.since > CLOSES) this.close(); return;
      case 'opens': if (this.since > ASKS && this.hint) this.hint.textContent = t().ring.notes.asks; return;
      case 'talk': this.listen(seconds); return;
      default:
    }
  }

  /** The small choice for the sound that was heard last */
  private ask(): void {
    if (this.mode === 'ask') this.since = 0;
    if (this.mode !== 'none') return;
    this.begin();
    this.enter('ask');
  }
  /** At once, by a key or a finger, or out of the choice */
  rate(way: 'up' | 'down'): void {
    if (this.mode === 'none') this.begin();
    if (this.mode !== 'none' && this.mode !== 'ask') return;
    const subject = this.subjects[this.at]!, { marks } = this.does.list;
    marks.set(subject.place, subject.take, way === 'up' ? 'super' : 'no');
    this.does.list.draw();
    this.say(fill(t().ring.notes.rated[way], { what: this.nameOf(subject) }));
    this.close();
    this.post('thumb', { mark: way }, subject);
  }
  /** The old button has marked what plays in a place */
  marked(place: Place): void {
    const { marks } = this.does.list, take = marks.now(place), moment = this.does.moment();
    // It goes through all of them, one press each: only where it stops is what somebody thinks
    if (this.settles && this.settles.of !== `${place}/${take}`) this.settle();
    clearTimeout(this.settles?.timer);
    this.settles = { of: `${place}/${take}`, timer: setTimeout(() => this.settle(), SETTLES), send: () => this.post('mark', { mark: marks.of(place, take) ?? 'none' }, { place, take, heard: null }, undefined, moment) };
  }
  /** Now, for example because the page goes away */
  settle(): void {
    const { settles } = this;
    this.settles = null;
    if (!settles) return;
    clearTimeout(settles.timer);
    settles.send();
  }

  /** For as long as something is held. The microphone is only opened now. */
  async talk(): Promise<void> {
    if (!this.does.post || this.ending || (this.mode !== 'none' && this.mode !== 'ask')) return;
    if (this.mode === 'none') this.begin();
    this.enter('opens');
    this.does.quiet(true);
    const what = await this.microphone.begin();
    switch (what) {
      case 'on': this.dead = 0; this.enter('talk'); return;
      // They have let go meanwhile, and maybe something else is open by now
      case 'gone': return;
      default:
        this.does.quiet(false);
        this.write(what === 'refused' ? t().ring.notes.refused : t().ring.notes.noMicrophone);
    }
  }
  /** Let go: send it */
  done(): void {
    if (this.mode === 'opens') { this.stop(); this.say(t().ring.notes.short); return; }
    if (this.mode !== 'talk') return;
    const { seconds } = this.microphone, moment = this.moment, subject = this.subjects[this.at]!;
    if (seconds < SHORTEST) { this.stop(); this.say(t().ring.notes.short); return; }
    this.close();
    this.ending = true;
    void this.microphone.end().then((voice) => {
      this.ending = false;
      this.does.quiet(false);
      if (voice) this.post('voice', {}, subject, voice, moment);
    });
  }
  /** Away with it, whatever it is */
  drop(): void {
    switch (this.mode) {
      case 'opens': case 'talk': this.stop(); this.say(t().ring.notes.dropped); return;
      default: this.close();
    }
  }
  private stop(): void {
    this.microphone.drop();
    this.does.quiet(false);
    this.close();
  }

  /** A field for a line of text. why: what did not work before. */
  write(why = ''): void {
    if (!this.does.post) return;
    if (this.mode === 'none') this.begin();
    if (this.mode === 'talk' || this.mode === 'write') return;
    this.enter('write', why);
  }
  private sendText(): void {
    const text = this.field?.value.trim(), subject = this.subjects[this.at]!;
    this.close();
    if (text) this.post('text', { text }, subject);
  }

  /** The code for a phone, until somebody has opened it there */
  offer(address: string): void {
    if (this.mode !== 'none' && this.mode !== 'ask') return;
    this.enter('scan', address);
  }
  phoneHere(): void { if (this.mode === 'scan') this.close(); this.say(t().ring.notes.phoneHere); }
  /** A phone talks for this page */
  apart(what: 'begin' | 'end' | 'drop', id: string): void {
    switch (what) {
      case 'begin':
        if (!['none', 'ask', 'scan'].includes(this.mode)) return;
        this.begin();
        this.enter('apart');
        this.does.quiet(true);
        return;
      default:
        if (this.mode !== 'apart') return;
        this.does.quiet(false);
        this.close();
        if (what === 'end') this.post('voice', { apart: true, id }, this.subjects[this.at]!);
    }
  }

  /** Something was sent, or could not be */
  told(state: State): void {
    this.state = state;
    if (state.arrived && !state.waiting) { this.show(t().ring.notes.arrived, 'fine', SHORT); return; }
    if (this.left <= 0) this.tellState();
  }
  /** A voice has arrived: soon it is text */
  async reads(id: string): Promise<void> {
    const text = await understood(id), words = t().ring.notes;
    if (text !== null) this.show(text ? fill(words.understood, { text }) : words.notUnderstood, text ? 'fine' : 'waits', LONG);
  }
  /** Large, where everything is said that plays */
  say(text: string): void { this.does.list.announce(text); }

  private tellState(): void {
    const { waiting, trouble } = this.state, words = t().ring.notes, n = { n: waiting };
    this.left = 0;
    this.status.hidden = !waiting;
    if (!waiting) return;
    const text = { line: words.waiting, full: words.full, stranger: words.stranger, refused: words.notWanted }[trouble ?? 'line'];
    this.show(fill(text, n), 'waits', 0);
  }
  private show(text: string, className: string, seconds: number): void {
    this.status.textContent = text;
    this.status.className = `opinion-state ${className}`;
    this.status.hidden = false;
    this.left = seconds;
  }

  /** Everything is remembered as it is now: the fight goes on while somebody thinks */
  private begin(): void {
    const { log, list } = this.does, { marks } = list;
    this.moment = this.does.moment();
    this.at = 0;
    const chosen = (place: Place): Subject => ({ heard: null, place, take: marks.now(place) });
    // The murmur is there all the time and nobody means it, except for whoever is just choosing it
    const all = log.meant(list.place).flatMap((heard): Subject[] => (isPlace(heard.slot) && heard.slot !== 'crowdBed' ? [{ heard, place: heard.slot, take: heard.take }] : []));
    if (!all.length && list.place !== 'crowdBed') all.push(chosen(list.place ?? 'blow'));
    this.subjects = list.place === 'crowdBed' ? [chosen('crowdBed'), ...all] : [...all, chosen('crowdBed')];
  }
  private other(by: 1 | -1): void {
    this.at = (this.at + by + this.subjects.length) % this.subjects.length;
    this.enter('ask');
  }
  private post(kind: Note['kind'], more: Partial<Pick<Note, 'id' | 'mark' | 'text' | 'apart'>>, subject: Subject, voice?: { type: string; data: ArrayBuffer }, moment = this.moment): void {
    if (!this.does.post || !moment) return;
    const { log, list } = this.does, { heard } = subject;
    const about: About = {
      ...moment,
      sound: { slot: subject.place, take: takeName(subject.take), words: list.marks.name(subject.place, subject.take).words, at: heard && when(heard) },
      before: log.before(heard, 5).map((h) => ({ slot: h.slot, take: takeName(h.take), at: when(h) })),
    };
    void this.does.post.add({ id: newId(), game: GAME, at: new Date().toISOString(), kind, ...more, about }, voice);
  }
  private nameOf({ place, take }: Subject): string { const { ring } = t(); return fill(ring.plays, { place: ring.places[place], what: this.does.list.marks.spoken(place, take) }); }

  private listen(seconds: number): void {
    const level = this.microphone.level(), words = t().ring.notes;
    if (this.microphone.seconds >= LONGEST) { this.done(); return; }
    if (!level || !this.bar || !this.hint) return;
    this.dead = level.dead ? this.dead + seconds : 0;
    this.bar.style.transform = `scaleX(${level.much.toFixed(3)})`;
    const text = this.dead > DEAD ? words.dead : words.letGo;
    if (this.hint.textContent !== text) this.hint.textContent = text;
    this.panel.classList.toggle('dead', this.dead > DEAD);
  }

  private close(): void { this.enter('none'); }
  /** why: what stands above the field, or in the code */
  private enter(mode: Mode, why = ''): void {
    this.mode = mode;
    this.since = 0;
    this.bar = this.hint = this.field = null;
    this.panel.className = `opinion ${mode}`;
    this.panel.replaceChildren(...this.inside(mode, why));
    this.panel.hidden = mode === 'none';
    (this.field as HTMLInputElement | null)?.focus();
  }
  private inside(mode: Mode, why: string): Node[] {
    const words = t().ring.notes, subject = this.subjects[this.at], about = make('p.about', {}, subject ? fill(words.about, { what: this.nameOf(subject) }) : ''), drops = make('small', {}, words.drops[this.does.by()]);
    const all = (...nodes: (Node | string)[]): Node[] => nodes.filter((n): n is Node => typeof n !== 'string');
    switch (mode) {
      case 'none': return [];
      case 'ask': return all(
        make('div.way', { className: 'way yes' }, icon('thumbUp'), words.up), make('p.about', {}, this.nameOf(subject!)), make('div.way', { className: 'way no' }, icon('thumbDown'), words.down),
        this.subjects.length > 1 ? make('small', {}, words.other) : '', this.does.post ? make('small', {}, words.longer) : '');
      case 'opens': return all(make('div.way', {}, icon('microphone')), this.hint = make('p', {}));
      case 'talk':
        this.bar = make('i');
        return all(make('div.way', { className: 'way live' }, icon('microphone'), words.talks), make('div.loud', {}, this.bar), about, this.hint = make('p', {}, words.letGo), drops);
      case 'apart': return all(make('div.way', { className: 'way live' }, icon('microphone'), words.phoneTalks), about);
      case 'scan': return all(scan(why), make('p', {}, words.scan), make('button', { type: 'button', onclick: () => this.close() }, t().ring.close));
      case 'write': {
        this.field = make('input', { type: 'text', maxLength: 500, autocomplete: 'off', enterKeyHint: 'send', placeholder: words.field });
        this.field.setAttribute('aria-label', words.field);
        // The letters belong to the field and not to the feet. Letting go still arrives: whoever walked when it opened would go on.
        this.field.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.isComposing) return;
          switch (e.key) {
            case 'Enter': e.preventDefault(); this.sendText(); return;
            case 'Escape': this.close(); return;
            default:
          }
        });
        return all(why ? make('p.why', {}, why) : '', about, this.field, make('div.row', {}, make('button', { type: 'button', onclick: () => this.sendText() }, words.send), make('button', { type: 'button', onclick: () => this.close() }, words.close)));
      }
    }
  }
}
/** The marks of marks.ts for all and for none, as somebody reads them who does not know them */
export const takeName = (take: string): string => ({ '': 'drawn', '*': 'all' })[take] ?? take;

/** Three buttons at the edge: thumb up, thumb down, and one that is held to talk */
export function noteFingers(notes: Notes, talks: boolean): HTMLElement {
  const words = t().ring.notes, button = (name: string, label: string): HTMLButtonElement => make('button', { type: 'button', tabIndex: -1, ariaLabel: label, title: label }, icon(name));
  const up = button('thumbUp', words.up), down = button('thumbDown', words.down), speak = button('microphone', words.speak);
  up.onclick = () => notes.rate('up');
  down.onclick = () => notes.rate('down');
  speak.addEventListener('pointerdown', (e) => { speak.setPointerCapture(e.pointerId); void notes.talk(); });
  speak.addEventListener('pointerup', (e) => {
    const { left, right, top, bottom } = speak.getBoundingClientRect(), rim = 24;
    if (e.clientX < left - rim || e.clientX > right + rim || e.clientY < top - rim || e.clientY > bottom + rim) notes.drop(); else notes.done();
  });
  speak.addEventListener('pointercancel', () => notes.drop());
  // Holding a finger on it is no wish for a menu
  speak.addEventListener('contextmenu', (e) => e.preventDefault());
  return make('div.opinion-fingers', {}, up, down, ...(talks ? [speak] : []));
}
