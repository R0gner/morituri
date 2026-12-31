/** What was heard, and of which sound somebody speaks who says something now. */
import type { Slot } from '../sound';
import { PLACES, type Place } from './marks';

export interface Heard { slot: Slot; take: string; /** Milliseconds, as Date.now() says it */ at: number }
/** Milliseconds: the air of a blow and its hit are one sound, and what begins so close together is one moment */
const SAME = 1200, MOMENT = 400;
const KEEPS = 30;

export const isPlace = (slot: Slot): slot is Place => (PLACES as readonly Slot[]).includes(slot);

export class HeardLog {
  private readonly all: Heard[] = [];
  constructor(private readonly now: () => number = () => Date.now()) {}

  add(slot: Slot, take: string): void {
    const at = this.now(), known = this.all.find((h) => h.slot === slot && h.take === take && at - h.at < SAME);
    // It is the same one, only later: the hit is what somebody hears
    if (known) this.all.splice(this.all.indexOf(known), 1);
    this.all.push({ slot, take, at });
    if (this.all.length > KEEPS) this.all.shift();
  }
  /**
   * What somebody can mean, the most likely one first, each only once. A deadly blow and the cry about it are one moment: then it is the one whose
   * place is chosen in the list, and otherwise the last one.
   */
  meant(place: Place | null): Heard[] {
    const back = this.all.filter((h) => isPlace(h.slot)).reverse(), last = back[0];
    if (!last) return [];
    const mine = back.find((h) => h.slot === place && last.at - h.at < MOMENT), out: Heard[] = [];
    for (const h of mine ? [mine, ...back] : back) if (!out.some((o) => o.slot === h.slot && o.take === h.take)) out.push(h);
    return out;
  }
  /** The last ones before this one, the latest first */
  before(than: Heard | null, count: number): Heard[] { return this.all.filter((h) => h !== than && (!than || h.at <= than.at)).slice(-count).reverse(); }
}
