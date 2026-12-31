/** The whole screen: on a phone the bar of the browser takes a fifth of the height. Inside of the lobby this is up to the lobby. */

/** Phones, not tablets or computers with a touch screen */
const isPhone = (): boolean => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
/** From the home screen, or with F11: there is no bar, and nothing to switch */
const isWhole = (): boolean => !document.fullscreenElement && (matchMedia('(display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true);

/** Milliseconds: the bars of the system leave a little later than the page is told, and nobody waits for a browser that says nothing */
const SETTLES = 250, LONGEST = 1200;
const wait = (ms: number): Promise<void> => new Promise((done) => { setTimeout(done, ms); });

export class FullScreen {
  /** The browser has refused it: only a finger, a mouse or a key may ask for it */
  refused = false;
  /** Left on purpose: from then on only the button brings it back */
  private left = false;

  constructor(changed: () => void) {
    document.addEventListener('fullscreenchange', () => {
      changed();
      // Another app or a dark screen ends it as well, and nobody wanted that
      if (!document.fullscreenElement) setTimeout(() => { if (!document.hidden && !document.fullscreenElement) this.left = true; }, 500);
    });
  }
  get on(): boolean { return !!document.fullscreenElement; }
  /** switch: it can be had. home: only from the home screen, as on iPhones. none: there is nothing to do. */
  get way(): 'switch' | 'home' | 'none' {
    if (isWhole()) return 'none';
    if (document.fullscreenEnabled) return 'switch';
    return isPhone() ? 'home' : 'none';
  }
  async toggle(): Promise<void> {
    this.refused = false;
    if (this.on) { await document.exitFullscreen(); return; }
    this.left = false;
    this.refused = !(await this.fill());
  }
  /** Held upright: fills the screen and lays the page on its side, also for whoever has switched off turning */
  async sideways(): Promise<void> {
    this.left = false;
    if (this.on) await this.lay(); else await this.fill();
  }
  /** With the press that begins a fight on a phone. Says when the window is as large as it will be, so that the arena is made for that one. null: it stays as it is. */
  begin(): Promise<void> | null {
    if (!isPhone() || this.left || this.on || this.way !== 'switch') return null;
    return Promise.race([this.fill().then((filled) => (filled ? wait(SETTLES) : undefined)), wait(LONGEST)]);
  }

  private async fill(): Promise<boolean> {
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { return false; }
    await this.lay();
    return true;
  }
  /** Computers and tablets may refuse to turn */
  private async lay(): Promise<void> {
    const turning = screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> };
    await turning.lock?.('landscape').catch(() => undefined);
  }
}
