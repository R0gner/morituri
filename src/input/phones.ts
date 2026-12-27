/**
 * Whether a phone that is a controller is still there. The lobby says so only after 6 seconds, but it passes on what a phone sends, and
 * that comes about three times a second also when nobody touches it. So silence says it sooner. Seconds.
 */

/** So long without a word is a short gap in the network. After `still` nobody is held up by it, but whoever holds the phone does nothing. */
const GAP = 0.5, STILL = 0.9;
/** So much silence, and they are gone. Every time with words in between takes half as long away: a phone that sleeps says something once a second. */
const GONE = 1.5;
/** So long with words, and they are back */
const BACK = 0.8;
/** Only a phone that has said the same so often is expected to go on like that. Others tell only what is new. */
const STEADY = 4;
/** Not longer for one picture: after a pause of this page nobody has been silent */
const LONGEST = 0.1;

export class Phone {
  gone = false;
  private since = 0;
  private lost = 0;
  private fine = 0;
  private same = 0;
  private said = '';

  heard(said: string): void {
    this.since = 0;
    this.same = said === this.said ? this.same + 1 : Math.min(this.same, STEADY);
    this.said = said;
  }
  get still(): boolean { return this.same >= STEADY && this.since > STILL; }
  pass(seconds: number): void {
    if (this.same < STEADY) return;
    const much = Math.min(seconds, LONGEST);
    this.since += much;
    const there = this.since <= GAP;
    this.fine = there ? this.fine + much : 0;
    this.lost = Math.max(0, Math.min(GONE, this.lost + (there ? -much / 2 : much)));
    if (this.lost >= GONE) this.gone = true;
    if (this.fine < BACK) return;
    if (this.gone) this.lost = 0;
    this.gone = false;
  }
}
