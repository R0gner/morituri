/** Small corner counter showing drawn frames per second when enabled in settings. */
import { make } from './dom';

const WINDOW = 0.5;

export class Fps {
  readonly element = make('div.fps', { hidden: true });
  private frames = 0;
  private elapsed = 0;
  private shown = '';

  /** Show or hide the counter, resetting the rolling window when switched on. */
  set on(show: boolean) {
    if (this.element.hidden === !show) return;
    this.element.hidden = !show;
    this.frames = 0;
    this.elapsed = 0;
    this.shown = '';
    this.element.textContent = '';
  }

  /** Called once per rendered frame with real seconds since the previous frame. */
  tick(seconds: number): void {
    if (this.element.hidden || seconds <= 0 || seconds > 1) return;
    this.frames++;
    this.elapsed += seconds;
    if (this.elapsed < WINDOW) return;
    const text = `${Math.round(this.frames / this.elapsed)} FPS`;
    this.frames = 0;
    this.elapsed = 0;
    if (text === this.shown) return;
    this.shown = text;
    this.element.textContent = text;
  }
}
