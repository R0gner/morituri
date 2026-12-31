/** The narrow list at the edge: which variant plays in which place, what somebody thinks of it, and a few things to do. On a phone it is a bar at the top. */
import { fill, icon, make } from '../ui';
import { t } from '../i18n';
import { ARMS_NAMES, type Arms } from './stage';
import { Marks, PLACES, type Place } from './marks';

export type Press = 'up' | 'down' | 'left' | 'right' | 'mark' | 'fold';
const DOES = ['arms', 'end', 'told', 'write', 'anew', 'phone', 'leave'] as const;
type Does = (typeof DOES)[number];
/** Only there if somebody listens */
export type More = 'write' | 'anew' | 'phone';
const MORE: readonly Does[] = ['write', 'anew', 'phone'] satisfies More[];
type Row = Place | Does;
const isPlace = (row: Row): row is Place => (PLACES as readonly Row[]).includes(row);
/** Seconds for which it is said large what plays now */
const SAYS = 1.8;

export interface Doing {
  arms(): Arms;
  take(arms: Arms): void;
  end(): void;
  leave(): void;
  /** What else can be done here */
  readonly more: readonly More[];
  other(what: More): void;
  /** Somebody has said what they think of what plays there */
  marked(place: Place): void;
  /** A variant was changed there, so that it can be heard at once */
  changed(place: Place): void;
}

/** Something new, with what it means for those who do not see it */
function dot(label: string): HTMLElement {
  const e = make('i.fresh', { title: label });
  e.setAttribute('role', 'img');
  e.setAttribute('aria-label', label);
  return e;
}

export class List {
  readonly element = make('div.trial');
  /** Large, for a moment */
  readonly says = make('div.trial-says', { hidden: true });
  readonly marks = new Marks();
  private readonly told = make('div.trial-told', { hidden: true });
  private row: Row = 'blow';
  private folded = false;
  private left = 0;
  private byPad = false;

  constructor(private readonly does: Doing) { this.says.setAttribute('role', 'status'); this.draw(); }
  get elements(): HTMLElement[] { return [this.element, this.says, this.told]; }
  /** The text is open: then nothing of it goes on below */
  get reading(): boolean { return !this.told.hidden; }
  /** The place somebody looks at */
  get place(): Place | null { return isPlace(this.row) ? this.row : null; }
  private get doing(): readonly Does[] { return DOES.filter((d) => !MORE.includes(d) || (this.does.more as readonly Does[]).includes(d)); }

  pass(seconds: number): void { if (this.left > 0 && (this.left -= seconds) <= 0) this.says.hidden = true; }

  press(what: Press, byPad = false): void {
    if (byPad !== this.byPad) { this.byPad = byPad; this.draw(); }
    if (this.reading) { this.told.hidden = true; return; }
    switch (what) {
      case 'fold': this.fold(); return;
      case 'mark': this.act(this.row); return;
      case 'left': case 'right': this.go(this.row, what === 'left' ? -1 : 1); return;
      default: this.choose(this.next(what === 'up' ? -1 : 1));
    }
  }
  /** Something has arrived */
  draw(): void {
    const { ring } = t(), button = (className: string, label: string, onclick: () => void, ...inside: (Node | string | false)[]): HTMLButtonElement => make('button', { className, type: 'button', tabIndex: -1, ariaLabel: label, title: label, onclick }, ...inside);
    const fold = button('fold', this.folded ? ring.open : ring.fold, () => this.fold(), this.folded ? ring.open : ring.fold);
    this.element.classList.toggle('folded', this.folded);
    this.element.replaceChildren(
      make('div.slots', {}, fold, ...(this.folded ? [] : PLACES.map((place) => {
        const mark = this.marks.of(place), fresh = this.marks.freshOf(place), { letter, words } = this.marks.name(place), on = place === this.row, name = ring.places[place];
        return make('div', { className: `slot${on ? ' on' : ''}` },
          button('what', name, () => this.choose(on && document.body.classList.contains('touch') ? PLACES[(PLACES.indexOf(place) + 1) % PLACES.length]! : place), name, fresh > 0 && dot(`${fresh} ${ring.notes.fresh}`)),
          make('div.which', {}, button('go', `${name}: ${ring.back}`, () => this.go(place, -1), icon('less')), make('span.words', {}, letter && make('b', {}, letter), ` ${words}`, this.marks.isFresh(place) && dot(ring.notes.fresh)), button('go', `${name}: ${ring.on}`, () => this.go(place, 1), icon('more'))),
          button(`mark ${mark ?? 'none'}`, `${name}: ${ring.mark}`, () => { this.choose(place, false); this.act(place); }, mark ? ring.marks[mark] : ring.mark));
      }))),
      ...(this.folded ? [] : [make('div.does', {}, ...this.doing.map((row) => button(row === this.row ? 'do on' : 'do', this.label(row), () => { this.choose(row, false); this.act(row); }, this.label(row))))]),
      ...(this.folded ? [] : [make('p.keys', {}, `${this.byPad ? ring.byPad : ring.byKeys} ${ring.notes[`${this.byPad ? 'byPad' : 'byKeys'}${this.does.more.length ? '' : 'Alone'}`]}`)]),
    );
  }

  private label(row: Does): string {
    const { ring } = t();
    switch (row) {
      case 'arms': return ring.arms[this.does.arms()];
      case 'write': case 'anew': case 'phone': return ring.notes[row];
      default: return ring[row];
    }
  }
  /** Folded away only the places are there */
  private next(by: 1 | -1): Row { const rows: readonly Row[] = this.folded ? PLACES : [...PLACES, ...this.doing]; return rows[(Math.max(0, rows.indexOf(this.row)) + by + rows.length) % rows.length]!; }
  private fold(): void { this.folded = !this.folded; if (!isPlace(this.row)) this.row = 'blow'; this.draw(); }
  private choose(row: Row, says = true): void {
    this.row = row;
    this.draw();
    if (says && this.folded && isPlace(row)) this.say(row);
  }
  private go(row: Row, by: 1 | -1): void {
    if (row === 'arms') { this.arm(by); return; }
    if (!isPlace(row)) return;
    this.marks.go(row, by);
    this.row = row;
    this.draw();
    this.say(row);
    this.does.changed(row);
  }
  private act(row: Row): void {
    switch (row) {
      case 'arms': this.arm(1); return;
      case 'end': this.does.end(); return;
      case 'leave': this.does.leave(); return;
      case 'told': this.tell(); return;
      case 'write': case 'anew': case 'phone': this.does.other(row); return;
      default: this.marks.mark(row); this.draw(); this.say(row); this.does.marked(row);
    }
  }
  private arm(by: 1 | -1): void {
    this.does.take(ARMS_NAMES[(ARMS_NAMES.indexOf(this.does.arms()) + by + ARMS_NAMES.length) % ARMS_NAMES.length]!);
    this.row = 'arms';
    this.draw();
  }
  private say(place: Place): void {
    const { ring } = t(), mark = this.marks.of(place);
    this.announce(fill(ring.plays, { place: ring.places[place], what: this.marks.spoken(place) }), ...(mark ? [make('small', { className: mark }, ring.marks[mark])] : []));
  }
  announce(text: string, ...more: Node[]): void {
    this.says.replaceChildren(make('span', {}, text), ...more);
    this.says.hidden = false;
    this.left = SAYS;
  }
  private tell(): void {
    const { ring } = t(), text = this.marks.told(), pre = make('pre', {}, text), says = make('p', {}, ''), close = (): void => { this.told.hidden = true; };
    const copy = async (): Promise<void> => {
      let there = true;
      try { await navigator.clipboard.writeText(text); } catch {
        getSelection()?.selectAllChildren(pre);
        try { there = document.execCommand('copy'); } catch { there = false; }
      }
      says.textContent = there ? ring.copied : ring.notCopied;
    };
    this.told.replaceChildren(pre, says, make('div.row', {}, make('button', { type: 'button', tabIndex: -1, onclick: () => void copy() }, ring.copy), make('button', { type: 'button', tabIndex: -1, onclick: close }, ring.close)));
    this.told.hidden = false;
    void copy();
  }
}
