/** Names of people: up to twelve letters, and wherever they stand there is little room. A long one is written smaller, as far as --least in ui.css. If that is not enough it is shortened, and then the letters stay as large as those of the others. */
import { make } from './dom';

/** A little less than there is room for: browsers round widths */
const ROOM = 0.985;
function fit(e: HTMLElement): void {
  e.style.removeProperty('--fits');
  const { clientWidth: room, scrollWidth: needs } = e;
  if (!room || needs <= room) return;
  e.style.setProperty('--fits', ((room / needs) * ROOM).toFixed(3));
  if (e.scrollWidth > e.clientWidth) e.style.removeProperty('--fits');
}
/** Before the first picture they are in, and whenever their room has changed */
const sizes = new ResizeObserver((all) => { for (const { target } of all) fit(target as HTMLElement); });
// Their own letters may come later than the names
void document.fonts.ready.then(() => { document.querySelectorAll<HTMLElement>('.fits').forEach(fit); });
document.fonts.addEventListener('loadingdone', () => { document.querySelectorAll<HTMLElement>('.fits').forEach(fit); });

export function fitted<E extends HTMLElement>(e: E): E {
  e.classList.add('fits');
  sizes.observe(e);
  return e;
}
export const nameTag = (name: string): HTMLElement => fitted(make('span.name', {}, name));
