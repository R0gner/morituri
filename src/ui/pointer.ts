/** The pointer of whoever aims with the mouse, in their colour. It is that of the browser, so it is never behind the hand. */
import { lightness } from './dom';

const SIZE = 32;
/** A dark rim is seen on light sand, a light one in the night and around dark colours */
const drawing = (color: string): string => {
  const cross = 'M16 2v7M16 23v7M2 16h7M23 16h7', line = (stroke: string, wide: number): string => `<g fill="none" stroke="${stroke}" stroke-width="${wide}" stroke-linecap="round"><circle cx="16" cy="16" r="8"/><path d="${cross}"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">${lightness(color) < 0.1 ? line('#fff0d0', 6.5) : line('#140a05', 5.5)}${line(color, 2.5)}<circle cx="16" cy="16" r="1.8" fill="#fff" stroke="#140a05"/></svg>`;
};
let shown: string | null = null;
/** null: nobody aims with it */
export function showPointer(color: string | null): void {
  if (color === shown) return;
  shown = color;
  const { classList, style } = document.documentElement;
  classList.toggle('aims', !!color);
  if (color) style.setProperty('--pointer', `url("data:image/svg+xml,${encodeURIComponent(drawing(color))}") ${SIZE / 2} ${SIZE / 2}`);
}
