/** Small helpers for plain DOM. */
const FILES = import.meta.glob<string>('./icons/*.svg', { query: '?raw', import: 'default', eager: true });

type Child = Node | string | null | false | undefined;
/** make('div.plate', { onclick }, 'text') */
export function make<K extends keyof HTMLElementTagNameMap>(what: K | `${K}.${string}`, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = what.split('.'), e = document.createElement(tag as K);
  if (classes.length) e.className = classes.join(' ');
  Object.assign(e, props);
  e.append(...children.filter((c): c is Node | string => !!c));
  return e;
}
/** Only for our own pictures. The policy of the page forbids style="..." in them. */
export function svg(code: string, name = ''): HTMLElement {
  const e = make('i', { className: `icon ${name}`.trim(), innerHTML: code });
  e.setAttribute('aria-hidden', 'true');
  return e;
}
export function icon(name: string, color?: string): HTMLElement {
  const code = FILES[`./icons/${name}.svg`];
  if (!code) throw new Error(`There is no icon ${name}`);
  const e = svg(code, `icon-${name}`);
  if (color) e.style.color = color;
  return e;
}
export const fill = (text: string, values: Readonly<Record<string, string | number>>): string => text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));

/** How light a colour is for eyes, 0 to 1, as WCAG says it */
export function lightness(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** Darker than that, letters stand out less than 3 to 1 from the black shadow the others have */
const DARK = 0.1;
/** A name in the colour of its person: all of them go through here. Dark ones get a light shadow. */
export function inColor(e: HTMLElement, color: string): void {
  e.style.color = color;
  e.classList.toggle('dark', lightness(color) < DARK);
}
