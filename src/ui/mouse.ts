/** The mouse of a laptop at the television lies somewhere, and nobody means it. It only counts once somebody moves it, and is hidden until then. */

/** Pixels from where it lay: a bump against the table is less */
const MOVED = 8;

export class Mouse {
  /** Somebody has it in the hand */
  awake = false;
  private at: { x: number; y: number } | null = null;
  private lay: { x: number; y: number } | null = null;

  /** points: is told what lies below it whenever it has really moved */
  constructor(private readonly points: (to: Element) => void, private readonly page: HTMLElement = document.documentElement) {
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && this.moved(e.clientX, e.clientY) && e.target instanceof Element) this.points(e.target); }, true);
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') this.wake(); else this.rest(); }, true);
    this.rest();
  }
  /** Something was pressed on another device */
  rest(): void {
    this.awake = false;
    this.lay = this.at;
    this.page.classList.add('no-mouse');
  }
  /** Whether it has really moved. The browser also says so when something else appears below it. */
  private moved(x: number, y: number): boolean {
    const { at } = this;
    this.at = { x, y };
    this.lay ??= this.at;
    if (at && at.x === x && at.y === y) return false;
    if (!this.awake && Math.max(Math.abs(x - this.lay.x), Math.abs(y - this.lay.y)) > MOVED) this.wake();
    return this.awake;
  }
  private wake(): void {
    this.awake = true;
    this.page.classList.remove('no-mouse');
  }
}
